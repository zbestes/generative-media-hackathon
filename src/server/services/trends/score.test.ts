import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickHook, scoreSignal } from './score';

const now = new Date('2026-11-28T12:00:00Z');
const daysAgo = (n: number) => new Date(now.getTime() - n * 86_400_000);

test('a long-running, recently seen ad scores higher than a short-lived one', () => {
  const longRun = scoreSignal({ source: 'meta_ad_library', metrics: { runDays: 45 }, lastSeenAt: daysAgo(1) }, now);
  const shortRun = scoreSignal({ source: 'meta_ad_library', metrics: { runDays: 3 }, lastSeenAt: daysAgo(1) }, now);
  assert.ok(longRun > shortRun, `${longRun} > ${shortRun}`);
  assert.ok(longRun <= 1 && shortRun >= 0);
});

test('the same ad loses score as it goes stale', () => {
  const fresh = scoreSignal({ source: 'meta_ad_library', metrics: { runDays: 30 }, lastSeenAt: daysAgo(2) }, now);
  const stale = scoreSignal({ source: 'meta_ad_library', metrics: { runDays: 30 }, lastSeenAt: daysAgo(120) }, now);
  assert.ok(fresh > stale);
});

test('reach and views count as performance when run length is unknown', () => {
  const big = scoreSignal({ source: 'tiktok_top_ads', metrics: { views: 5_000_000 }, lastSeenAt: daysAgo(3) }, now);
  const small = scoreSignal({ source: 'tiktok_top_ads', metrics: { views: 2_000 }, lastSeenAt: daysAgo(3) }, now);
  assert.ok(big > small);
});

test('curated examples get a fixed middle score so live data can outrank them', () => {
  const curated = scoreSignal({ source: 'curated', metrics: {}, lastSeenAt: null }, now);
  assert.equal(curated, 0.5);
});

test('pickHook takes the strongest hook that serves the goal, recent signals only', () => {
  const signals = [
    { hookType: 'sizzle_asmr' as const, score: 0.9, lastSeenAt: daysAgo(2) },
    { hookType: 'sizzle_asmr' as const, score: 0.8, lastSeenAt: daysAgo(5) },
    { hookType: 'pov_arrival' as const, score: 0.95, lastSeenAt: daysAgo(1) },
    // Eski sinyal sayılmaz.
    { hookType: 'first_bite' as const, score: 1, lastSeenAt: daysAgo(200) },
  ];
  // pov_arrival product_promo'ya hizmet etmez; sizzle_asmr toplamda öne geçer.
  assert.equal(pickHook('product_promo', signals, now), 'sizzle_asmr');
  assert.equal(pickHook('restaurant_promo', signals, now), 'pov_arrival');
});

test('pickHook falls back to the goal default without usable signals', () => {
  assert.equal(pickHook('new_product', [], now), 'plating_reveal');
  assert.equal(pickHook('product_promo', [{ hookType: null, score: 1, lastSeenAt: daysAgo(1) }], now), 'food_pull');
});

test('a tie keeps the goal default, so equal curated scores never change the choice', () => {
  const curated = [
    { hookType: 'sizzle_asmr' as const, score: 0.5, lastSeenAt: null },
    { hookType: 'food_pull' as const, score: 0.5, lastSeenAt: null },
  ];
  assert.equal(pickHook('product_promo', curated, now), 'food_pull');
});

test('a manual import cannot inflate its own score with claimed metrics', () => {
  assert.equal(scoreSignal({ source: 'manual', metrics: { runDays: 999, views: 1e9 }, lastSeenAt: now }, now), 0.4);
});
