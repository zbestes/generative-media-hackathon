import { and, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { HOOKS, HOOK_TYPES, type HookType } from '../../../shared/hooks';
import type { SocialGoal } from '../../../shared/social';
import { env, falMode } from '../../config/env';
import { db } from '../../db/client';
import { hookSignals, type HookSignal } from '../../db/schema';
import { errorMessage } from '../../lib/http-error';
import { mockMediaProvider, type MediaProvider } from '../fal/provider';
import { analyzeSignal } from './analyzer';
import { pickHook, scoreSignal } from './score';
import { curatedSource } from './sources/curated';
import { createMetaAdLibrarySource } from './sources/meta-ad-library';
import type { RawSignal, SignalSource } from './sources/types';

/**
 * Kanca/trend hattı:
 *  1. Toplama: her etkin kaynaktan örnekler alınır ve (kaynak, dış kimlik) üzerinden eklenir ya da güncellenir.
 *  2. Etiketleme: kanca türü olmayan örnekler (tur başına en fazla TRENDS_ANALYZE_PER_RUN) vision/metin modeliyle
 *     etiketlenir; başarısız olan bir daha denenmez (analysisError).
 *  3. Puanlama: tüm örnekler yeniden puanlanır (performans + tazelik, score.ts).
 *  4. Tüketim: prompt kurucu bir amaç için `trendingHook(goal)` ile en güçlü kancayı alır.
 */
const DAY_MS = 86_400_000;

export interface RefreshSummary {
  fetched: number;
  analyzed: number;
  failed: number;
  skippedSources: string[];
}

export function defaultSources(): SignalSource[] {
  const list = (value: string) => value.split(',').map((item) => item.trim()).filter(Boolean);
  return [
    curatedSource,
    createMetaAdLibrarySource({
      token: env.META_AD_LIBRARY_TOKEN,
      searchTerms: list(env.TRENDS_SEARCH_TERMS),
      countries: list(env.TRENDS_COUNTRIES).map((code) => code.toUpperCase()),
    }),
  ];
}

/** Örnekleri ekler ya da günceller; var olan etiket ve analiz korunur (yeniden ücretli analiz yapılmaz). */
export function upsertSignals(signals: readonly RawSignal[], now: Date = new Date()): number {
  db.transaction(() => {
    for (const signal of signals) {
      const metrics = signal.metrics ?? {};
      const lastSeenAt = signal.lastSeenAt ?? null;
      const score = scoreSignal({ source: signal.source, metrics, lastSeenAt }, now);
      db.insert(hookSignals)
        .values({
          source: signal.source,
          externalId: signal.externalId,
          url: signal.url ?? null,
          mediaUrl: signal.mediaUrl ?? null,
          thumbnailUrl: signal.thumbnailUrl ?? null,
          caption: signal.caption ?? null,
          advertiser: signal.advertiser ?? null,
          country: signal.country ?? null,
          format: signal.format ?? null,
          startedAt: signal.startedAt ?? null,
          lastSeenAt,
          metrics,
          hookType: signal.hookType ?? null,
          hookDescription: signal.hookDescription ?? null,
          analysis: signal.analysis ?? null,
          analyzedAt: signal.hookType ? now : null,
          score,
        })
        .onConflictDoUpdate({
          target: [hookSignals.source, hookSignals.externalId],
          set: {
            url: signal.url ?? null,
            caption: signal.caption ?? null,
            lastSeenAt,
            metrics,
            score,
            // Küratörlü örneklerin tarifi koddan gelir: güncellenirse tabloya da yansısın.
            ...(signal.hookType ? { hookType: signal.hookType, hookDescription: signal.hookDescription ?? null, analysis: signal.analysis ?? null } : {}),
          },
        })
        .run();
    }
  });
  return signals.length;
}

/** Etiketsiz örnekleri modelle etiketler. Mock modda model çağrılmaz. */
export async function analyzePending(provider: MediaProvider, limit: number, now: Date = new Date()): Promise<{ analyzed: number; failed: number }> {
  if (provider.mode === 'mock' || limit <= 0) return { analyzed: 0, failed: 0 };
  const pending = db
    .select()
    .from(hookSignals)
    .where(and(isNull(hookSignals.hookType), isNull(hookSignals.analysisError)))
    // En güçlü örnekler önce: sınırlı bütçe en çok işe yarayanlara gitsin.
    .orderBy(sql`${hookSignals.score} DESC`)
    .limit(limit)
    .all();
  let analyzed = 0;
  let failed = 0;
  for (const signal of pending) {
    try {
      const result = await analyzeSignal(provider, {
        caption: signal.caption,
        advertiser: signal.advertiser,
        imageUrl: signal.thumbnailUrl,
      });
      db.update(hookSignals)
        .set({ hookType: result.hookType, hookDescription: result.hookDescription, format: result.format ?? signal.format, analysis: result.analysis, analyzedAt: now })
        .where(eq(hookSignals.id, signal.id))
        .run();
      analyzed += 1;
    } catch (err) {
      db.update(hookSignals).set({ analysisError: errorMessage(err).slice(0, 300), analyzedAt: now }).where(eq(hookSignals.id, signal.id)).run();
      failed += 1;
    }
  }
  return { analyzed, failed };
}

/** Tazelik zamanla düştüğü için puanlar her turda yeniden hesaplanır. */
export function rescoreAll(now: Date = new Date()): void {
  const rows = db.select().from(hookSignals).where(ne(hookSignals.source, 'curated')).all();
  db.transaction(() => {
    for (const row of rows) {
      const score = scoreSignal({ source: row.source, metrics: row.metrics, lastSeenAt: row.lastSeenAt }, now);
      if (score !== row.score) db.update(hookSignals).set({ score }).where(eq(hookSignals.id, row.id)).run();
    }
  });
}

export async function refreshTrends(opts: {
  sources?: SignalSource[];
  provider?: MediaProvider;
  analyzeLimit?: number;
  now?: Date;
} = {}): Promise<RefreshSummary> {
  const now = opts.now ?? new Date();
  const summary: RefreshSummary = { fetched: 0, analyzed: 0, failed: 0, skippedSources: [] };
  for (const source of opts.sources ?? defaultSources()) {
    if (!source.enabled()) {
      summary.skippedSources.push(source.name);
      continue;
    }
    try {
      summary.fetched += upsertSignals(await source.fetch(), now);
    } catch (err) {
      // Bir kaynağın hatası diğerlerini durdurmaz; tur sessizce geçmesin diye loglanır.
      console.error(`[trends] source ${source.name} failed: ${errorMessage(err)}`);
      summary.skippedSources.push(source.name);
    }
  }
  // Sunucuda paylaşılan fal anahtarı yok (kullanıcılar kendi anahtarını kullanır): zamanlanmış turda live modda
  // etiketleme atlanır; küratörlü sinyaller zaten etiketli geldiği için kanca sıralaması çalışmaya devam eder.
  const provider = opts.provider ?? (falMode === 'mock' ? mockMediaProvider : null);
  const analysis = provider
    ? await analyzePending(provider, opts.analyzeLimit ?? env.TRENDS_ANALYZE_PER_RUN, now)
    : { analyzed: 0, failed: 0 };
  summary.analyzed = analysis.analyzed;
  summary.failed = analysis.failed;
  rescoreAll(now);
  return summary;
}

function labelledSignals(): Array<Pick<HookSignal, 'hookType' | 'score' | 'lastSeenAt'>> {
  return db
    .select({ hookType: hookSignals.hookType, score: hookSignals.score, lastSeenAt: hookSignals.lastSeenAt })
    .from(hookSignals)
    .where(isNotNull(hookSignals.hookType))
    .all();
}

/** Prompt kurucunun kullandığı seçim: amaç için şu an en güçlü kanca. */
export function trendingHook(goal: SocialGoal, now: Date = new Date()): HookType {
  return pickHook(goal, labelledSignals(), now);
}

export interface HookTrend {
  hookType: HookType;
  signals: number;
  liveSignals: number;
  totalScore: number;
  overlayTr: string;
  examples: Array<{ source: string; description: string; advertiser: string | null; url: string | null; runDays: number | null }>;
}

/** Arayüz/rapor için: kanca türü başına son 45 günün özeti, güçlüden zayıfa. */
export function hookTrends(now: Date = new Date()): HookTrend[] {
  const cutoff = now.getTime() - 45 * DAY_MS;
  const rows = db.select().from(hookSignals).where(isNotNull(hookSignals.hookType)).all();
  const trends = HOOK_TYPES.map((hookType): HookTrend => {
    const own = rows
      .filter((row) => row.hookType === hookType && (!row.lastSeenAt || row.lastSeenAt.getTime() >= cutoff))
      .sort((a, b) => b.score - a.score);
    return {
      hookType,
      signals: own.length,
      liveSignals: own.filter((row) => row.source !== 'curated').length,
      totalScore: Number(own.reduce((sum, row) => sum + row.score, 0).toFixed(3)),
      overlayTr: HOOKS[hookType].overlayTr,
      examples: own.slice(0, 3).map((row) => ({
        source: row.source,
        description: row.hookDescription ?? '',
        advertiser: row.advertiser,
        url: row.url,
        runDays: row.metrics.runDays ?? null,
      })),
    };
  });
  return trends.sort((a, b) => b.totalScore - a.totalScore);
}

export function startTrendsWorker(): () => void {
  let busy = false;
  const run = async () => {
    if (busy) return;
    busy = true;
    try {
      const summary = await refreshTrends();
      console.info(
        `[trends] refreshed: ${summary.fetched} fetched, ${summary.analyzed} analyzed, ${summary.failed} failed${
          summary.skippedSources.length ? `, skipped ${summary.skippedSources.join(', ')}` : ''
        }`,
      );
    } catch (err) {
      console.error('[trends] refresh failed', err);
    } finally {
      busy = false;
    }
  };
  void run();
  const timer = setInterval(run, env.TRENDS_REFRESH_HOURS * 60 * 60_000);
  return () => clearInterval(timer);
}
