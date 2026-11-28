import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMetaAdLibrarySource, toRawSignal } from './meta-ad-library';

const now = new Date('2026-11-28T12:00:00Z');

test('an ad still running counts its run length up to today', () => {
  const signal = toRawSignal({ id: '1', ad_delivery_start_time: '2026-10-29T00:00:00+0000', page_name: 'Köz', ad_creative_bodies: ['Lahmacun'] }, now);
  assert.equal(signal.metrics?.runDays, 30);
  assert.equal(signal.advertiser, 'Köz');
  assert.equal(signal.lastSeenAt, now);
});

test('a stopped ad counts only its delivery window', () => {
  const signal = toRawSignal(
    { id: '2', ad_delivery_start_time: '2026-11-01T00:00:00+0000', ad_delivery_stop_time: '2026-11-06T00:00:00+0000', eu_total_reach: 12000 },
    now,
  );
  assert.equal(signal.metrics?.runDays, 5);
  assert.equal(signal.metrics?.reachUpper, 12000);
});

test('the source sends the documented parameters, follows paging and drops duplicates across terms', async () => {
  const calls: string[] = [];
  const pages: Record<string, unknown> = {
    first: { data: [{ id: 'a', page_name: 'P', ad_delivery_start_time: '2026-11-01' }], paging: { next: 'https://graph.facebook.com/next' } },
    next: { data: [{ id: 'b' }, { not: 'an ad' }] },
  };
  const fakeFetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const body = url.startsWith('https://graph.facebook.com/next') ? pages.next : pages.first;
    return new Response(JSON.stringify(body), { status: 200 });
  }) as typeof fetch;

  const source = createMetaAdLibrarySource({ token: 't', searchTerms: ['lahmacun', 'döner'], countries: ['DE', 'NL'], fetch: fakeFetch, now: () => now });
  const signals = await source.fetch();

  const first = new URL(calls[0]);
  assert.equal(first.pathname, '/v27.0/ads_archive');
  assert.equal(first.searchParams.get('search_terms'), 'lahmacun');
  assert.equal(first.searchParams.get('ad_type'), 'ALL');
  assert.equal(first.searchParams.get('ad_reached_countries'), '["DE","NL"]');
  assert.ok(first.searchParams.get('fields')?.includes('ad_delivery_start_time'));
  // İki terim de aynı iki reklamı getirdi: tekilleştirilir, bozuk kayıt atılır.
  assert.deepEqual(signals.map((s) => s.externalId).sort(), ['a', 'b']);
});

test('the source is disabled without a token and fails loudly on an HTTP error', async () => {
  assert.equal(createMetaAdLibrarySource({ token: undefined, searchTerms: [], countries: [] }).enabled(), false);
  const failing = createMetaAdLibrarySource({
    token: 't', searchTerms: ['x'], countries: ['DE'],
    fetch: (async () => new Response('{"error":{"message":"secret detail"}}', { status: 400 })) as typeof fetch,
  });
  await assert.rejects(failing.fetch(), (err: Error) => err.message.includes('HTTP 400') && !err.message.includes('secret detail'));
});
