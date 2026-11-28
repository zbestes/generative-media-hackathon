/**
 * fal Platform API — istek başına gerçek maliyet.
 * GET https://api.fal.ai/v1/models/billing-events?request_id=…  (BILLING veya FULL yetkili anahtar ister)
 * Doküman: https://fal.ai/docs/platform-apis/v1/models/billing-events.md
 */

const BILLING_EVENTS_URL = 'https://api.fal.ai/v1/models/billing-events';
/** fal tek istekte en fazla 50 request id kabul eder. */
export const MAX_REQUEST_IDS_PER_CALL = 50;
/** fal sorgu aralığını 90 günle sınırlar. */
const MAX_RANGE_MS = 89 * 24 * 60 * 60 * 1000;

interface BillingEvent {
  request_id: string;
  cost_total?: number | string | null;
  cost_estimate_nano_usd?: number | string | null;
}

interface BillingEventsResponse {
  billing_events?: BillingEvent[];
  next_cursor?: string | null;
  has_more?: boolean;
}

/** Anahtarın faturalama okuma yetkisi yok (401/403). */
export class BillingUnauthorizedError extends Error {
  constructor(status: number) {
    super(`fal billing API rejected the key (${status})`);
  }
}

function eventNanoUsd(event: BillingEvent): number {
  const nano = Number(event.cost_estimate_nano_usd);
  if (Number.isFinite(nano)) return Math.round(nano);
  const usd = Number(event.cost_total);
  return Number.isFinite(usd) ? Math.round(usd * 1e9) : 0;
}

export type BillingCostFetcher = (requestIds: string[], since: Date) => Promise<Map<string, number>>;

/**
 * Verilen isteklerin maliyetini nano-USD olarak döner. Henüz faturalanmamış (veya hiç faturalanmayacak)
 * istekler haritada yer almaz. Bir isteğin birden fazla olayı varsa toplanır.
 */
export function createBillingCostFetcher(apiKey: string, fetchImpl: typeof fetch = fetch): BillingCostFetcher {
  return async (requestIds, since) => {
    const costs = new Map<string, number>();
    if (requestIds.length === 0) return costs;
    const start = new Date(Math.max(since.getTime(), Date.now() - MAX_RANGE_MS));
    let cursor: string | null | undefined;
    do {
      const params = new URLSearchParams({ request_id: requestIds.join(','), start: start.toISOString(), limit: '1000' });
      if (cursor) params.set('cursor', cursor);
      const res = await fetchImpl(`${BILLING_EVENTS_URL}?${params}`, {
        headers: { Authorization: `Key ${apiKey}`, Accept: 'application/json' },
      });
      if (res.status === 401 || res.status === 403) throw new BillingUnauthorizedError(res.status);
      if (!res.ok) throw new Error(`fal billing API responded ${res.status}`);
      const body = (await res.json()) as BillingEventsResponse;
      for (const event of body.billing_events ?? []) {
        costs.set(event.request_id, (costs.get(event.request_id) ?? 0) + eventNanoUsd(event));
      }
      cursor = body.has_more ? body.next_cursor : null;
    } while (cursor);
    return costs;
  };
}
