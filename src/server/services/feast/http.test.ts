import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../../lib/http-error';
import { HttpFeastClient } from './http';

const BASE = 'https://feast.test/api/v1';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

type Reply = { status?: number; json?: unknown; headers?: Record<string, string> } | Error;

/** Sıradaki yanıtları dönen ve çağrıları kaydeden sahte fetch. */
function fakeFetch(replies: Reply[]) {
  const calls: Call[] = [];
  const queue = [...replies];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const reply = queue.shift();
    if (!reply) throw new Error(`unexpected request: ${String(url)}`);
    if (reply instanceof Error) throw reply;
    return new Response(JSON.stringify(reply.json ?? {}), { status: reply.status ?? 200, headers: reply.headers });
  }) as typeof fetch;
  return { impl, calls };
}

function clientWith(replies: Reply[]) {
  const { impl, calls } = fakeFetch(replies);
  const slept: number[] = [];
  const client = new HttpFeastClient('fk_live_test', BASE, impl, async (ms) => {
    slept.push(ms);
  });
  return { client, calls, slept };
}

const ME = { account: { id: 36, business_name: 'Köz', plan_level: 4 }, key: { access: 'read_write' } };

async function rejectsWithCode(promise: Promise<unknown>, code: string): Promise<HttpError> {
  try {
    await promise;
  } catch (err) {
    assert.ok(err instanceof HttpError, 'expected HttpError');
    assert.equal(err.code, code);
    return err;
  }
  throw new assert.AssertionError({ message: `expected rejection with ${code}` });
}

test('keeps the /api/v1 path prefix and sends the bearer key', async () => {
  const { client, calls } = clientWith([{ json: ME }]);
  const account = await client.getAccount();
  assert.equal(calls[0].url, `${BASE}/me`);
  assert.equal(calls[0].headers.Authorization, 'Bearer fk_live_test');
  assert.deepEqual(account, { id: 36, businessName: 'Köz', access: 'read_write' });
});

test('maps menu items: string price, category, menu id, picture url', async () => {
  const { client, calls } = clientWith([
    { json: { data: [{ id: 27 }, { id: 28 }] } },
    {
      json: {
        id: 27,
        content: {
          categories: [
            {
              id: 1,
              name: 'Pizzalar',
              items: [
                {
                  id: 7,
                  name: 'Karışık Pizza',
                  price: '340.50',
                  description: 'Bol kaşar',
                  badges: ['popular'],
                  allergens: ['gluten', 'milk'],
                  item_picture_url: 'https://assets.feast.test/p.webp',
                },
                { id: 8, name: 'Fotoğrafsız', price: '10', description: '', item_picture_url: '' },
              ],
            },
          ],
        },
      },
    },
    { json: { id: 28, content: { categories: [{ name: 'İçecek', items: [{ id: 7, name: 'Çay', price: '35' }] }] } } },
  ]);

  const products = await client.listProducts();

  assert.deepEqual(
    calls.map((c) => c.url),
    [`${BASE}/menus`, `${BASE}/menus/27`, `${BASE}/menus/28`],
  );
  assert.deepEqual(products[0], {
    id: '7',
    menuId: 27,
    name: 'Karışık Pizza',
    description: 'Bol kaşar',
    category: 'Pizzalar',
    price: 340.5,
    currency: 'TRY',
    imageUrl: 'https://assets.feast.test/p.webp',
    badges: ['popular'],
    allergens: ['gluten', 'milk'],
  });
  // Boş string'ler "yok" sayılır: foto var/yok ayrımı buna dayanır.
  assert.equal(products[1].imageUrl, null);
  assert.equal(products[1].description, null);
  // Aynı item id iki menüde olabilir; menuId ile ayrışır.
  assert.deepEqual([products[2].id, products[2].menuId], ['7', 28]);
});

test('falls back to the account name when the account has no restaurants', async () => {
  const { client } = clientWith([{ json: { data: [] } }, { json: ME }]);
  const restaurant = await client.getRestaurant();
  assert.equal(restaurant.name, 'Köz');
  assert.equal(restaurant.id, 'account-36');
  assert.deepEqual(restaurant.openingHours, []);
});

test('maps restaurant working hours and accent colour', async () => {
  const { client } = clientWith([
    {
      json: {
        data: [
          {
            id: 3,
            name: 'Köz Ocakbaşı',
            about: 'Ocakbaşı',
            tags: ['kebap', 'ızgara'],
            working_hours: { monday: { is_open: true, open: '11:00', close: '23:00' }, sunday: { is_open: false } },
            profile_picture_url: 'https://assets.feast.test/logo.webp',
            menu_utilities: { appearance: { accent: '#FF3434' }, socials: { instagram: 'https://instagram.com/koz' } },
          },
        ],
      },
    },
    { json: ME },
  ]);
  const restaurant = await client.getRestaurant();
  assert.equal(restaurant.cuisine, 'kebap · ızgara');
  assert.equal(restaurant.menuTheme.primaryColor, '#FF3434');
  assert.deepEqual(restaurant.openingHours[0], { day: 'mon', open: '11:00', close: '23:00', closed: false });
  assert.deepEqual(restaurant.openingHours[6], { day: 'sun', open: null, close: null, closed: true });
  // Veride olmayan gün kapalı sayılır.
  assert.equal(restaurant.openingHours[1].closed, true);
});

test('maps campaigns from the data envelope', async () => {
  const { client } = clientWith([
    { json: { data: [{ id: 5, title: 'Yaz', description: '', image_url: 'https://a/x.webp', start_date: '2026-12-01', end_date: null }] } },
  ]);
  assert.deepEqual(await client.listCampaigns(), [
    { id: '5', title: 'Yaz', description: null, imageUrl: 'https://a/x.webp', startsAt: '2026-12-01', endsAt: null },
  ]);
});

const errorCases: Array<[number, string, string]> = [
  [401, 'invalid_api_key', 'FEAST_INVALID_KEY'],
  [401, 'missing_api_key', 'FEAST_INVALID_KEY'],
  [403, 'plan_required', 'FEAST_PLAN_REQUIRED'],
  [403, 'account_unavailable', 'FEAST_ACCOUNT_UNAVAILABLE'],
  [403, 'insufficient_scope', 'FEAST_READ_ONLY_KEY'],
  [404, 'item_not_found', 'FEAST_NOT_FOUND'],
  [500, 'internal_error', 'FEAST_API_ERROR'],
];
for (const [status, feastCode, appCode] of errorCases) {
  test(`maps feast error ${feastCode} to ${appCode}`, async () => {
    const { client } = clientWith([{ status, json: { error: { code: feastCode, message: 'SECRET upstream text', details: {} } } }]);
    const err = await rejectsWithCode(client.getAccount(), appCode);
    assert.ok(!err.message.includes('SECRET'), 'upstream message must not reach the client');
  });
}

test('a non-JSON error body still fails closed as FEAST_API_ERROR', async () => {
  const impl = (async () => new Response('<html>502</html>', { status: 502 })) as typeof fetch;
  const client = new HttpFeastClient('k', BASE, impl);
  await rejectsWithCode(client.getAccount(), 'FEAST_API_ERROR');
});

test('a 200 with an unexpected shape is rejected, not passed through', async () => {
  const { client } = clientWith([{ json: { account: { id: 'not-a-number' } } }]);
  await rejectsWithCode(client.getAccount(), 'FEAST_API_ERROR');
});

test('network failure becomes FEAST_UNREACHABLE', async () => {
  const { client } = clientWith([new Error('ECONNRESET')]);
  await rejectsWithCode(client.getAccount(), 'FEAST_UNREACHABLE');
});

test('GET waits Retry-After on 429 and retries', async () => {
  const limited: Reply = { status: 429, headers: { 'Retry-After': '2' }, json: { error: { code: 'rate_limited' } } };
  const { client, calls, slept } = clientWith([limited, { json: ME }]);
  await client.getAccount();
  assert.equal(calls.length, 2);
  assert.deepEqual(slept, [2000]);
});

test('GET gives up after the retry budget', async () => {
  const limited: Reply = { status: 429, headers: { 'Retry-After': '1' }, json: { error: { code: 'rate_limited' } } };
  const { client, calls } = clientWith([limited, limited, limited]);
  await rejectsWithCode(client.getAccount(), 'FEAST_RATE_LIMITED');
  assert.equal(calls.length, 3);
});

test('GET does not sleep through a long Retry-After', async () => {
  const { client, calls, slept } = clientWith([
    { status: 429, headers: { 'Retry-After': '60' }, json: { error: { code: 'rate_limited' } } },
  ]);
  await rejectsWithCode(client.getAccount(), 'FEAST_RATE_LIMITED');
  assert.equal(calls.length, 1);
  assert.deepEqual(slept, []);
});

test('PATCH sends the idempotency key and is never auto-retried', async () => {
  const { client, calls, slept } = clientWith([
    { status: 429, headers: { 'Retry-After': '1' }, json: { error: { code: 'rate_limited' } } },
  ]);
  await rejectsWithCode(client.updateProductText(27, '7', { description: 'Yeni' }, 'key-1'), 'FEAST_RATE_LIMITED');
  assert.equal(calls.length, 1);
  assert.deepEqual(slept, []);
  assert.equal(calls[0].url, `${BASE}/menus/27/items/7`);
  assert.equal(calls[0].method, 'PATCH');
  assert.equal(calls[0].headers['Idempotency-Key'], 'key-1');
  assert.deepEqual(calls[0].body, { description: 'Yeni' });
});

test('validation_error keeps field details for the UI', async () => {
  const { client } = clientWith([
    { status: 400, json: { error: { code: 'validation_error', message: 'x', details: { badges: ['unknown badge'] } } } },
  ]);
  const err = await rejectsWithCode(client.updateProductText(27, '7', { badges: ['nope'] }, 'k'), 'FEAST_VALIDATION_ERROR');
  assert.deepEqual(err.details, { badges: ['unknown badge'] });
});

test('media writes are refused without calling feast', async () => {
  const { client, calls } = clientWith([]);
  const media = { publicUrl: null, localPath: '/x.png', mimeType: 'image/png' };
  await rejectsWithCode(client.updateProductImage(27, '7', media), 'FEAST_MEDIA_UNSUPPORTED');
  await rejectsWithCode(
    client.createCampaign({ title: 't', description: null, startsAt: null, endsAt: null, image: media }),
    'FEAST_MEDIA_UNSUPPORTED',
  );
  assert.equal(calls.length, 0);
});
