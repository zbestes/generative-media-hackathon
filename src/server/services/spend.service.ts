import { asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { FalSpendDTO, FalSpendTracking } from '../../shared/types';
import { env } from '../config/env';
import { db } from '../db/client';
import { falRequests, type FalRequest } from '../db/schema';
import { errorMessage } from '../lib/http-error';
import {
  BillingUnauthorizedError,
  MAX_REQUEST_IDS_PER_CALL,
  createBillingCostFetcher,
  type BillingCostFetcher,
} from './fal/billing';
import { mediaProvider } from './fal/provider';

/**
 * Proje başına fal harcaması:
 *  1. fal'a gönderilen her istek `fal_requests` tablosuna proje ile birlikte yazılır.
 *  2. Arka plan turu, maliyeti bilinmeyen istekleri fal billing-events API'sinden sorar ve kaydeder.
 *  3. Bir gün geçtiği hâlde faturada görünmeyen istek (ör. başarısız iş) 0 sayılır.
 */

const RECONCILE_INTERVAL_MS = 60_000;
const UNAUTHORIZED_BACKOFF_MS = 30 * 60_000;
/** Bu süre sonunda hâlâ faturada olmayan istek ücretlendirilmemiş kabul edilir. */
const GIVE_UP_AFTER_MS = 24 * 60 * 60_000;

let tracking: FalSpendTracking = mediaProvider.mode === 'mock' ? 'mock' : 'unknown';
let pausedUntil = 0;

export function falSpendTracking(): FalSpendTracking {
  return tracking;
}

/** fal'a gönderilen bir isteği kaydeder (mock modda kayıt tutulmaz). */
export function recordFalRequest(entry: {
  requestId: string;
  projectId: string;
  endpointId: string;
  purpose: FalRequest['purpose'];
  generationId?: string | null;
}): void {
  if (mediaProvider.mode === 'mock') return;
  db.insert(falRequests)
    .values({
      id: entry.requestId,
      projectId: entry.projectId,
      generationId: entry.generationId ?? null,
      endpointId: entry.endpointId,
      purpose: entry.purpose,
    })
    .onConflictDoNothing()
    .run();
}

/** Maliyeti bilinmeyen en fazla 50 isteği sorgular. Test için dışa açık. */
export async function reconcileFalCosts(fetchCosts: BillingCostFetcher, now = new Date()): Promise<void> {
  // En uzun süredir sorulmayanlar önce: uzun süren videolar yenilerin önünü tıkamasın.
  const pending = db
    .select()
    .from(falRequests)
    .where(isNull(falRequests.costNanoUsd))
    .orderBy(sql`${falRequests.costCheckedAt} IS NOT NULL`, asc(falRequests.costCheckedAt), asc(falRequests.createdAt))
    .limit(MAX_REQUEST_IDS_PER_CALL)
    .all();
  if (pending.length === 0) return;

  const since = new Date(Math.min(...pending.map((row) => row.createdAt.getTime())) - 60 * 60_000);
  let costs: Map<string, number>;
  try {
    costs = await fetchCosts(
      pending.map((row) => row.id),
      since,
    );
  } catch (err) {
    if (err instanceof BillingUnauthorizedError) {
      if (tracking !== 'unauthorized') {
        console.warn('[spend] fal anahtarı faturalama verisini okuyamıyor; FAL_BILLING_KEY olarak BILLING yetkili bir anahtar tanımlayın.');
      }
      tracking = 'unauthorized';
      pausedUntil = now.getTime() + UNAUTHORIZED_BACKOFF_MS;
      return;
    }
    throw err;
  }
  tracking = 'ok';

  db.transaction(() => {
    for (const row of pending) {
      const cost = costs.get(row.id);
      const expired = now.getTime() - row.createdAt.getTime() > GIVE_UP_AFTER_MS;
      db.update(falRequests)
        .set({ costCheckedAt: now, ...(cost !== undefined ? { costNanoUsd: cost } : expired ? { costNanoUsd: 0 } : {}) })
        .where(eq(falRequests.id, row.id))
        .run();
    }
  });
}

export function startSpendWorker(): () => void {
  if (mediaProvider.mode === 'mock' || !env.FAL_KEY) return () => undefined;
  const fetchCosts = createBillingCostFetcher(env.FAL_BILLING_KEY ?? env.FAL_KEY);
  let running = false;
  const run = async () => {
    if (running || Date.now() < pausedUntil) return;
    running = true;
    try {
      await reconcileFalCosts(fetchCosts);
    } catch (err) {
      console.warn(`[spend] fal maliyetleri alınamadı: ${errorMessage(err)}`);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(run, 10_000);
  const timer = setInterval(run, RECONCILE_INTERVAL_MS);
  return () => {
    clearTimeout(first);
    clearInterval(timer);
  };
}

function spendRows(projectIds: string[]) {
  if (projectIds.length === 0) return [];
  return db
    .select({
      projectId: falRequests.projectId,
      nano: sql<number>`coalesce(sum(${falRequests.costNanoUsd}), 0)`,
      pending: count(sql`case when ${falRequests.costNanoUsd} is null then 1 end`),
    })
    .from(falRequests)
    .where(inArray(falRequests.projectId, projectIds))
    .groupBy(falRequests.projectId)
    .all();
}

const toUsd = (nano: number) => Number(nano) / 1e9;

export function projectSpend(projectId: string): FalSpendDTO {
  const row = spendRows([projectId])[0];
  return { totalUsd: toUsd(row?.nano ?? 0), pendingRequests: row?.pending ?? 0, tracking };
}

/** Proje listesi için: proje id → toplam USD. */
export function projectSpendTotals(projectIds: string[]): Map<string, number> {
  return new Map(spendRows(projectIds).map((row) => [row.projectId, toUsd(row.nano)]));
}

/** Test yardımcısı: modül durumunu sıfırlar. */
export function resetSpendTrackingForTests(next: FalSpendTracking = 'unknown'): void {
  tracking = next;
  pausedUntil = 0;
}
