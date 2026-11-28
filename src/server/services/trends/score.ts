import { DEFAULT_HOOK_FOR_GOAL, HOOKS, type HookType } from '../../../shared/hooks';
import type { SocialGoal } from '../../../shared/social';
import type { HookSignalMetrics, TrendSource } from '../../db/schema';

/**
 * Bir örneğin 0-1 arası puanı = %60 performans + %40 tazelik.
 *  - Performans: reklamın yayında kalma süresi (30 gün ve üstü tam puan), yoksa erişim ya da izlenme (logaritmik,
 *    10 milyon tam puan). Reklam kütüphaneleri harcama göstermez; uzun süre yayında kalan reklam, reklamverenin
 *    para harcamaya devam ettiği, yani işe yarayan reklamdır.
 *  - Tazelik: son 14 günde görülen tam puan, 90 günde sıfıra iner.
 * Küratörlü örnekler sabit 0.5, elle eklenenler 0.4 alır: canlı veri geldikçe onları geçer.
 */
const FULL_RUN_DAYS = 30;
const FULL_AUDIENCE = 10_000_000;
const FRESH_DAYS = 14;
const STALE_DAYS = 90;
/** pickHook yalnızca bu süre içinde görülen örnekleri sayar. */
const TREND_WINDOW_DAYS = 45;
const DAY_MS = 86_400_000;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const logScore = (value: number | undefined) => (value && value > 1 ? clamp01(Math.log10(value) / Math.log10(FULL_AUDIENCE)) : 0);

function freshness(lastSeenAt: Date | null, now: Date): number {
  if (!lastSeenAt) return 0;
  const age = (now.getTime() - lastSeenAt.getTime()) / DAY_MS;
  if (age <= FRESH_DAYS) return 1;
  return clamp01(1 - (age - FRESH_DAYS) / (STALE_DAYS - FRESH_DAYS));
}

export function scoreSignal(
  signal: { source: TrendSource; metrics: HookSignalMetrics; lastSeenAt: Date | null },
  now: Date = new Date(),
): number {
  if (signal.source === 'curated') return 0.5;
  // Elle eklenen örneğin metrikleri doğrulanamaz: sabit, küratörlüden düşük puan alır.
  if (signal.source === 'manual') return 0.4;
  const { runDays, reachUpper, views } = signal.metrics;
  const performance = Math.max(runDays ? clamp01(runDays / FULL_RUN_DAYS) : 0, logScore(reachUpper), logScore(views));
  return Number((0.6 * performance + 0.4 * freshness(signal.lastSeenAt, now)).toFixed(4));
}

export interface ScoredHook {
  hookType: HookType | null;
  score: number;
  lastSeenAt: Date | null;
}

/**
 * Amaç için en güçlü kanca: amaca hizmet eden kancaların son 45 gündeki puan toplamı (çok örnekle doğrulanan kanca
 * tek parlak örneği geçer). Kullanılabilir sinyal yoksa amacın varsayılanı.
 */
export function pickHook(goal: SocialGoal, signals: readonly ScoredHook[], now: Date = new Date()): HookType {
  const totals = new Map<HookType, number>();
  for (const signal of signals) {
    if (!signal.hookType || !HOOKS[signal.hookType].goals.includes(goal)) continue;
    // Küratörlü örneklerin lastSeenAt'i yoktur; onlar pencereye her zaman girer.
    const age = signal.lastSeenAt ? (now.getTime() - signal.lastSeenAt.getTime()) / DAY_MS : 0;
    if (age > TREND_WINDOW_DAYS) continue;
    totals.set(signal.hookType, (totals.get(signal.hookType) ?? 0) + signal.score);
  }
  // Eşitlikte amacın varsayılanı kalır: yalnızca küratörlü (eşit puanlı) örnekler varken seçim değişmez.
  let best: HookType = DEFAULT_HOOK_FOR_GOAL[goal];
  let bestTotal = totals.get(best) ?? 0;
  for (const [hookType, total] of totals) {
    if (total > bestTotal) {
      best = hookType;
      bestTotal = total;
    }
  }
  return best;
}
