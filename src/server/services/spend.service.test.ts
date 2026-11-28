import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_KEY = '';

const { eq } = await import('drizzle-orm');
const { generationRequestSchema } = await import('../../shared/schemas');
const { db, runMigrations } = await import('../db/client');
const { falRequests, generations, projects, users } = await import('../db/schema');
const { BillingUnauthorizedError, createBillingCostFetcher } = await import('./fal/billing');
const { projectSpend, projectSpendTotals, reconcileFalCosts, resetSpendTrackingForTests } = await import('./spend.service');

const emptyRestaurant = {
  id: 'r', name: 'R', description: null, cuisine: null, logoUrl: null, coverImageUrl: null, address: null, phone: null,
  openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const NOW = new Date('2026-11-28T12:00:00Z');
const HOUR = 60 * 60_000;

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  for (const id of ['p1', 'p2']) {
    db.insert(projects)
      .values({ id, userId: 'u1', name: id, feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant: emptyRestaurant })
      .run();
  }
});

beforeEach(() => {
  db.delete(falRequests).run();
  db.delete(generations).run();
  resetSpendTrackingForTests();
});

function insertRequest(id: string, projectId = 'p1', createdAt = new Date(NOW.getTime() - HOUR), generationId: string | null = null) {
  db.insert(falRequests)
    .values({ id, projectId, generationId, endpointId: 'fal-ai/x', purpose: 'generation', createdAt })
    .run();
}
const cost = (id: string) => db.select().from(falRequests).where(eq(falRequests.id, id)).get()!.costNanoUsd;

test('reconcile stores billed costs and leaves unbilled recent requests pending', async () => {
  insertRequest('billed');
  insertRequest('waiting');
  let asked: string[] = [];
  await reconcileFalCosts(async (ids) => {
    asked = ids;
    return new Map([['billed', 35_000_000]]);
  }, NOW);

  assert.deepEqual(asked.sort(), ['billed', 'waiting']);
  assert.equal(cost('billed'), 35_000_000);
  assert.equal(cost('waiting'), null);
  assert.deepEqual(projectSpend('p1'), { totalUsd: 0.035, pendingRequests: 1, tracking: 'ok' });
});

test('a request still missing from the bill after a day counts as free', async () => {
  insertRequest('old-failed', 'p1', new Date(NOW.getTime() - 25 * HOUR));
  await reconcileFalCosts(async () => new Map(), NOW);
  assert.equal(cost('old-failed'), 0);
});

test('a key without billing access marks tracking as unauthorized and keeps costs pending', async () => {
  insertRequest('r1');
  await reconcileFalCosts(async () => {
    throw new BillingUnauthorizedError(403);
  }, NOW);
  assert.equal(cost('r1'), null);
  assert.equal(projectSpend('p1').tracking, 'unauthorized');
});

test('spend is summed per project and survives deleting the generation', async () => {
  db.insert(generations)
    .values({
      id: 'g1',
      projectId: 'p1',
      kind: 'product_image',
      mode: 'normal',
      request: generationRequestSchema.parse({ mode: 'normal', themeId: 'minimal-studio' }),
      prompt: 'p',
    })
    .run();
  insertRequest('a', 'p1', undefined, 'g1');
  insertRequest('b', 'p1');
  insertRequest('c', 'p2');
  await reconcileFalCosts(async () => new Map([['a', 1_000_000_000], ['b', 250_000_000], ['c', 40_000_000]]), NOW);

  db.delete(generations).where(eq(generations.id, 'g1')).run();

  assert.equal(projectSpend('p1').totalUsd, 1.25);
  assert.deepEqual([...projectSpendTotals(['p1', 'p2'])].sort(), [['p1', 1.25], ['p2', 0.04]]);
  assert.equal(db.select().from(falRequests).where(eq(falRequests.id, 'a')).get()!.generationId, null);
});

test('the billing fetcher queries by request id, follows pages and sums events in nano-USD', async () => {
  const urls: URL[] = [];
  const pages = [
    { billing_events: [{ request_id: 'a', cost_estimate_nano_usd: '20000000' }], has_more: true, next_cursor: 'next' },
    { billing_events: [{ request_id: 'a', cost_total: 0.01 }, { request_id: 'b', cost_estimate_nano_usd: 5 }], has_more: false },
  ];
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    urls.push(new URL(String(input)));
    assert.equal((init?.headers as Record<string, string>).Authorization, 'Key secret');
    return new Response(JSON.stringify(pages[urls.length - 1]), { status: 200 });
  }) as typeof fetch;

  const costs = await createBillingCostFetcher('secret', fetchImpl)(['a', 'b'], new Date(Date.now() - HOUR));

  assert.equal(urls[0].pathname, '/v1/models/billing-events');
  assert.equal(urls[0].searchParams.get('request_id'), 'a,b');
  assert.ok(urls[0].searchParams.get('start'));
  assert.equal(urls[1].searchParams.get('cursor'), 'next');
  assert.deepEqual([...costs], [['a', 30_000_000], ['b', 5]]);
});

test('the billing fetcher reports a key without billing access', async () => {
  const fetchImpl = (async () => new Response('{}', { status: 403 })) as unknown as typeof fetch;
  await assert.rejects(createBillingCostFetcher('k', fetchImpl)(['a'], new Date()), BillingUnauthorizedError);
});
