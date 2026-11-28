import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeastClient } from './feast';
import {
  createShowcaseCache,
  loadPublicRestaurantLogos,
  loadShowcase,
  pickDishImages,
  pickRestaurantLogos,
  type Showcase,
  curateRestaurantAvatars,
  toCircleAvatar,
} from './showcase';
import sharp from 'sharp';

const row = (name: string, feastImageUrl: string | null) => ({ name, feastImageUrl });

test('keeps only https images that feast returned', () => {
  const picked = pickDishImages(
    [
      row('Adana Kebap', 'https://cdn.feast.example/adana.jpg'),
      row('No photo', null),
      row('Plain http', 'http://cdn.feast.example/insecure.jpg'),
      row('Script url', 'javascript:alert(1)'),
      row('Not a url', 'adana.jpg'),
    ],
    10,
  );
  assert.deepEqual(picked, [{ name: 'Adana Kebap', imageUrl: 'https://cdn.feast.example/adana.jpg' }]);
});

test('shows each image once and stops at the limit', () => {
  const picked = pickDishImages(
    [
      row('Lahmacun', 'https://cdn.feast.example/a.jpg'),
      row('Lahmacun (copy in a second project)', 'https://cdn.feast.example/a.jpg'),
      row('Humus', 'https://cdn.feast.example/b.jpg'),
      row('Künefe', 'https://cdn.feast.example/c.jpg'),
    ],
    2,
  );
  assert.deepEqual(
    picked.map((dish) => dish.imageUrl),
    ['https://cdn.feast.example/a.jpg', 'https://cdn.feast.example/b.jpg'],
  );
});

test('restaurant logos: only displayable ones, each restaurant once, capped', () => {
  const logos = pickRestaurantLogos(
    [
      { id: '1', name: 'Köz', logoUrl: 'https://assets.feast.example/koz.png' },
      { id: '1', name: 'Köz (second project)', logoUrl: 'https://assets.feast.example/koz.png' },
      { id: '2', name: 'No logo', logoUrl: null },
      { id: '3', name: 'Plain http', logoUrl: 'http://assets.feast.example/x.png' },
      { id: '4', name: 'Script', logoUrl: 'javascript:alert(1)' },
      { id: '5', name: 'Mock', logoUrl: 'data:image/svg+xml;utf8,<svg/>' },
      { id: '6', name: 'Over the cap', logoUrl: 'https://assets.feast.example/6.png' },
    ],
    2,
    true,
  );
  assert.deepEqual(logos, [
    { name: 'Köz', logoUrl: 'https://assets.feast.example/koz.png' },
    { name: 'Mock', logoUrl: 'data:image/svg+xml;utf8,<svg/>' },
  ]);
});

test('loadShowcase reads every restaurant and menu photo of the feast account', async () => {
  const client = {
    listRestaurants: async () => [
      { id: '10', name: 'Nar Meze', logoUrl: 'https://assets.feast.example/nar.png' },
      { id: '11', name: 'Pide Evi', logoUrl: 'https://assets.feast.example/pide.png' },
    ],
    listProducts: async () => [
      { name: 'Humus', imageUrl: 'https://assets.feast.example/humus.jpg' },
      { name: 'No photo', imageUrl: null },
    ],
  } as unknown as FeastClient;
  assert.deepEqual(await loadShowcase(client, 10), {
    logos: [
      { name: 'Nar Meze', logoUrl: 'https://assets.feast.example/nar.png' },
      { name: 'Pide Evi', logoUrl: 'https://assets.feast.example/pide.png' },
    ],
    dishes: [{ name: 'Humus', imageUrl: 'https://assets.feast.example/humus.jpg' }],
  });
});

const sample = (n: number): Showcase => ({ logos: [{ name: `R${n}`, logoUrl: `https://x.example/${n}.png` }], dishes: [] });

test('showcase cache reads feast once per TTL and shares one read between concurrent requests', async () => {
  let clock = 0;
  let calls = 0;
  const cache = createShowcaseCache(async () => sample(++calls), { ttlMs: 1000, retryMs: 100, now: () => clock });
  const [a, b] = await Promise.all([cache.get(), cache.get()]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  clock = 999;
  await cache.get();
  assert.equal(calls, 1);
  clock = 1000;
  assert.deepEqual(await cache.get(), sample(2));
});

test('showcase cache keeps the last good result when feast fails and waits before retrying', async () => {
  let clock = 0;
  let fail = false;
  let calls = 0;
  const errors: unknown[] = [];
  const cache = createShowcaseCache(
    async () => {
      calls += 1;
      if (fail) throw Object.assign(new Error('upstream'), { code: 'FEAST_API_ERROR' });
      return sample(calls);
    },
    { ttlMs: 1000, retryMs: 100, now: () => clock, onError: (error) => errors.push(error) },
  );
  assert.deepEqual(await cache.get(), sample(1));
  fail = true;
  clock = 1000;
  assert.deepEqual(await cache.get(), sample(1));
  assert.equal(errors.length, 1);
  clock = 1050;
  await cache.get();
  assert.equal(calls, 2, 'no retry inside the retry window');
  fail = false;
  clock = 1100;
  assert.deepEqual(await cache.get(), sample(3));
});

test('showcase cache returns null (no showcase) when the very first read fails', async () => {
  const cache = createShowcaseCache(
    async () => {
      throw new Error('down');
    },
    { ttlMs: 1000, retryMs: 100, now: () => 0 },
  );
  assert.equal(await cache.get(), null);
});

test('with live feast, embedded (mock) logos never reach the strip', () => {
  const logos = pickRestaurantLogos(
    [
      { id: 'r', name: 'Köz Ocakbaşı (old mock project)', logoUrl: 'data:image/svg+xml;utf8,<svg/>' },
      { id: '9', name: 'Real', logoUrl: 'https://assets.feast.example/real.png' },
    ],
    10,
  );
  assert.deepEqual(logos, [{ name: 'Real', logoUrl: 'https://assets.feast.example/real.png' }]);
});

/** feast'in herkese açık ucunu taklit eder: nokta başına sabit liste, ağ kullanılmaz. */
function fakeFeast(byPoint: Record<string, unknown>, status = 200): { fetch: typeof fetch; urls: string[] } {
  const urls: string[] = [];
  const impl = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    const key = new URL(url).searchParams.get('x') ?? '';
    return new Response(JSON.stringify(byPoint[key] ?? []), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
  return { fetch: impl, urls };
}

const pic = (n: number) => `https://assets.feast.tr/restaurant_pictures/${n}.jpg`;

test('public restaurants: real profile pictures only, anonymous and duplicate restaurants skipped, capped', async () => {
  const feast = fakeFeast({
    '29': [
      { id: 1, name: 'Archa Kadıköy ', profile_picture_url: pic(1), is_anonymous: false },
      { id: 2, name: 'Hidden', profile_picture_url: pic(2), is_anonymous: true },
      { id: 3, name: 'No picture', profile_picture_url: null, is_anonymous: false },
    ],
    '28': [
      { id: 1, name: 'Archa Kadıköy', profile_picture_url: pic(1), is_anonymous: false },
      { id: 4, name: 'Chop Burger', profile_picture_url: pic(4) },
      { id: 5, name: 'Over the cap', profile_picture_url: pic(5) },
    ],
  });
  const logos = await loadPublicRestaurantLogos(
    { baseUrl: 'https://mutfak.feast.example', points: [[29, 40.99], [28, 41.06]], fetch: feast.fetch },
    2,
  );
  assert.deepEqual(logos, [
    { name: 'Archa Kadıköy', logoUrl: pic(1) },
    { name: 'Chop Burger', logoUrl: pic(4) },
  ]);
  assert.deepEqual(feast.urls, [
    'https://mutfak.feast.example/rsts/get-nearest-url?x=29&y=40.99',
    'https://mutfak.feast.example/rsts/get-nearest-url?x=28&y=41.06',
  ]);
});

test('public restaurants: an HTTP error or a malformed answer fails the read (the cache keeps the last good list)', async () => {
  await assert.rejects(
    loadPublicRestaurantLogos({ baseUrl: 'https://f.example', points: [[29, 41]], fetch: fakeFeast({}, 503).fetch }, 10),
    (err: { code?: string }) => err.code === 'HTTP_503',
  );
  await assert.rejects(
    loadPublicRestaurantLogos({ baseUrl: 'https://f.example', points: [[29, 41]], fetch: fakeFeast({ '29': { message: 'nope' } }).fetch }, 10),
  );
});

/** Düz zeminli, ortasında `logo` boyutunda bir işaret olan sentetik logo. */
async function solidLogo(background: string, logo: { width: number; height: number }, markColor = '#ffffff'): Promise<Buffer> {
  const mark = await sharp({ create: { ...logo, channels: 3, background: markColor } }).png().toBuffer();
  return sharp({ create: { width: 900, height: 900, channels: 3, background } }).composite([{ input: mark, gravity: 'center' }]).png().toBuffer();
}

async function pixel(image: Buffer, x: number, y: number): Promise<number[]> {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * info.channels;
  return [data[at], data[at + 1], data[at + 2]];
}

test('a logo on a solid background keeps its own colour as the circle and fits whole inside it', async () => {
  const avatar = await toCircleAvatar(await solidLogo('#e03d19', { width: 600, height: 400 }));
  assert.ok(avatar);
  const meta = await sharp(avatar).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ['webp', 128, 128]);
  const [r, g, b] = await pixel(avatar, 2, 2);
  assert.ok(r > 200 && g < 90 && b < 60, `corner should be the logo red, got ${r},${g},${b}`);
  const [cr, cg, cb] = await pixel(avatar, 64, 64);
  assert.ok(cr > 230 && cg > 230 && cb > 230, 'the white mark is in the middle');
  // İşaret dairenin %72'sine sığdırılır: kenardan 10 px içeride hâlâ zemin rengi var.
  const [er] = await pixel(avatar, 64, 8);
  assert.ok(er > 200, 'the mark does not touch the top edge');
});

test('a thin line of text is left out: it would be unreadable inside a circle', async () => {
  assert.equal(await toCircleAvatar(await solidLogo('#ffffff', { width: 800, height: 60 }, '#141414')), null);
  assert.equal(await toCircleAvatar(await solidLogo('#141414', { width: 780, height: 90 })), null);
});

test('a photo fills the circle instead of being boxed', async () => {
  // Gerçek fotoğrafların kenar sapması 44–178 (feast ölçümü); dört renkli çeyrek bunu temsil eder.
  const quadrant = (background: string) => sharp({ create: { width: 150, height: 150, channels: 3, background } }).png().toBuffer();
  const photo = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#000000' } })
    .composite([
      { input: await quadrant('#c0392b'), top: 0, left: 0 },
      { input: await quadrant('#27ae60'), top: 0, left: 150 },
      { input: await quadrant('#2980b9'), top: 150, left: 0 },
      { input: await quadrant('#f1c40f'), top: 150, left: 150 },
    ])
    .png()
    .toBuffer();
  const avatar = await toCircleAvatar(photo);
  assert.ok(avatar);
  const corners = await Promise.all([[1, 1], [126, 1], [1, 126], [126, 126]].map(([x, y]) => pixel(avatar, x, y)));
  assert.ok(new Set(corners.map((c) => c.join(','))).size > 1, 'corners come from the photo, not a flat fill');
});

test('curation keeps the good avatars up to the cap, processes each picture once, and fails loudly if nothing works', async () => {
  const good = await solidLogo('#1c1c1e', { width: 500, height: 500 });
  const thin = await solidLogo('#141414', { width: 780, height: 90 });
  const files = new Map<string, Buffer>();
  let fetches = 0;
  const deps = {
    fetch: (async (input: string | URL | Request) => {
      fetches += 1;
      const url = String(input);
      if (url.includes('down')) return new Response('nope', { status: 503 });
      return new Response(url.includes('thin') ? thin : good);
    }) as typeof fetch,
    exists: (relPath: string) => files.has(relPath),
    write: async (relPath: string, data: Buffer) => {
      files.set(relPath, data);
    },
    toUrl: (relPath: string) => `/media/${relPath}`,
  };
  const logo = (name: string) => ({ name, logoUrl: `https://assets.feast.tr/restaurant_pictures/${name}.webp` });

  const picked = await curateRestaurantAvatars([logo('a'), logo('thin'), logo('b'), logo('c')], deps, 2);
  assert.deepEqual(picked.map((p) => p.name), ['a', 'b']);
  assert.ok(picked.every((p) => p.logoUrl.startsWith('/media/showcase/') && p.logoUrl.endsWith('.webp')));

  const before = fetches;
  await curateRestaurantAvatars([logo('a'), logo('thin'), logo('b')], deps, 2);
  assert.equal(fetches, before, 'accepted and rejected pictures are both remembered on disk');

  await assert.rejects(curateRestaurantAvatars([logo('down-1'), logo('down-2')], deps, 2), (err: { code?: string }) => err.code === 'NO_AVATARS');
});

test('logos are sized by circle geometry: corners of a square stay inside, a wide logo gets wider', async () => {
  const fullWidth = async (png: Buffer) => {
    const avatar = (await toCircleAvatar(png))!;
    const { data, info } = await sharp(avatar).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let left = info.width;
    let right = 0;
    const row = Math.floor(info.height / 2);
    for (let x = 0; x < info.width; x += 1) {
      const at = (row * info.width + x) * info.channels;
      if (data[at] > 200 && data[at + 1] > 200) {
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    return { avatar, width: right - left + 1 };
  };
  const square = await fullWidth(await solidLogo('#e03d19', { width: 500, height: 500 }));
  const wide = await fullWidth(await solidLogo('#e03d19', { width: 600, height: 300 }));
  // Kare: genişlik ≈ 128 × 0.88 / √2 ≈ 79 px; köşesi (merkezden uzaklık) yarıçapın içinde kalır.
  assert.ok(square.width >= 76 && square.width <= 82, `square width ${square.width}`);
  assert.ok(Math.hypot(square.width / 2, square.width / 2) < 64, 'square corners stay inside the circle');
  // 2:1 geniş logo kareden belirgin biçimde geniştir (≈ 128 × 0.88 × 2/√5 ≈ 100 px).
  assert.ok(wide.width >= 96 && wide.width <= 103, `wide width ${wide.width}`);
});
