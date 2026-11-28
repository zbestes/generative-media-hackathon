import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü, mock fal ve Meta belirteci yok.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-trends-'));
process.env.FAL_KEY = '';
process.env.META_AD_LIBRARY_TOKEN = '';

const { db, runMigrations } = await import('../../db/client');
const { hookSignals } = await import('../../db/schema');
const { refreshTrends, trendingHook, hookTrends, upsertSignals } = await import('./trends.service');
const { curatedSource } = await import('./sources/curated');
type MediaProvider = import('../fal/provider').MediaProvider;
type SignalSource = import('./sources/types').SignalSource;

const now = new Date('2026-11-28T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

/** Model yanıtını taklit eden sağlayıcı: canlı mod, ağ yok. */
function fakeProvider(answer: (prompt: string) => string): MediaProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    mode: 'live',
    calls,
    uploadFile: async () => 'unused',
    submit: async () => 'unused',
    status: async () => 'COMPLETED',
    result: async () => null,
    run: async (endpointId, input) => {
      calls.push(endpointId);
      return { requestId: 'r', data: { output: answer(String(input.prompt)) } };
    },
  };
}

const metaAds = (ads: Array<{ id: string; caption: string; runDays: number }>): SignalSource => ({
  name: 'meta_ad_library',
  enabled: () => true,
  fetch: async () =>
    ads.map((ad) => ({ source: 'meta_ad_library' as const, externalId: ad.id, caption: ad.caption, lastSeenAt: daysAgo(1), metrics: { runDays: ad.runDays } })),
});

const sizzleAnswer = JSON.stringify({
  hookType: 'sizzle_asmr', hookDescription: 'Köfte hits the grill with a loud sizzle.', format: 'reel',
  whyItWorks: 'Sound first.', sound: 'sizzle', pacing: 'fast', tags: ['grill'],
});

before(() => runMigrations());
beforeEach(() => {
  db.delete(hookSignals).run();
});

test('with only the curated library, each goal gets its default hook', async () => {
  const summary = await refreshTrends({ sources: [curatedSource], now });
  assert.ok(summary.fetched >= 10);
  assert.equal(summary.analyzed, 0, 'curated examples are already labelled');
  assert.equal(trendingHook('product_promo', now), 'food_pull');
  assert.equal(trendingHook('restaurant_promo', now), 'pov_arrival');
});

test('live, long-running ads are labelled once and then win over the curated default', async () => {
  const provider = fakeProvider(() => sizzleAnswer);
  const ads = metaAds([
    { id: 'a1', caption: 'Izgarada köfte', runDays: 40 },
    { id: 'a2', caption: 'Mangal keyfi', runDays: 35 },
  ]);
  const first = await refreshTrends({ sources: [curatedSource, ads], provider, analyzeLimit: 10, now });
  assert.equal(first.analyzed, 2);
  assert.equal(provider.calls.every((id) => id === 'openrouter/router'), true, 'no image: the text endpoint is used');
  assert.equal(trendingHook('product_promo', now), 'sizzle_asmr');

  // İkinci turda aynı reklamlar yeniden ücretli analize girmez.
  const second = await refreshTrends({ sources: [ads], provider, analyzeLimit: 10, now });
  assert.equal(second.analyzed, 0);
  assert.equal(provider.calls.length, 2);
});

test('an unusable model answer is recorded once and not retried', async () => {
  const provider = fakeProvider(() => 'no json here');
  await refreshTrends({ sources: [metaAds([{ id: 'b1', caption: 'x', runDays: 10 }])], provider, analyzeLimit: 5, now });
  const row = db.select().from(hookSignals).get()!;
  assert.equal(row.hookType, null);
  assert.ok(row.analysisError?.includes('unusable'));
  await refreshTrends({ sources: [], provider, analyzeLimit: 5, now });
  assert.equal(provider.calls.length, 1);
});

test('a failing source is skipped and the others still run', async () => {
  const broken: SignalSource = { name: 'meta_ad_library', enabled: () => true, fetch: async () => { throw new Error('HTTP 500'); } };
  const summary = await refreshTrends({ sources: [broken, curatedSource], now });
  assert.deepEqual(summary.skippedSources, ['meta_ad_library']);
  assert.ok(summary.fetched >= 10);
});

test('the analysis budget caps how many signals are labelled per run, strongest first', async () => {
  const provider = fakeProvider(() => sizzleAnswer);
  upsertSignals(
    [5, 50, 20].map((runDays, i) => ({ source: 'meta_ad_library' as const, externalId: `c${i}`, caption: 'c', lastSeenAt: daysAgo(1), metrics: { runDays } })),
    now,
  );
  await refreshTrends({ sources: [], provider, analyzeLimit: 1, now });
  const labelled = db.select().from(hookSignals).all().filter((row) => row.hookType);
  assert.equal(labelled.length, 1);
  assert.equal(labelled[0].metrics.runDays, 50);
});

test('hookTrends ranks hook types and shows live examples first', async () => {
  const provider = fakeProvider(() => sizzleAnswer);
  await refreshTrends({ sources: [curatedSource, metaAds([{ id: 'd1', caption: 'x', runDays: 60 }])], provider, analyzeLimit: 5, now });
  const [top] = hookTrends(now);
  assert.equal(top.hookType, 'sizzle_asmr');
  assert.equal(top.liveSignals, 1);
  assert.equal(top.examples[0].source, 'meta_ad_library');
  assert.equal(top.overlayTr, 'Sesini açın: {dish}');
});
