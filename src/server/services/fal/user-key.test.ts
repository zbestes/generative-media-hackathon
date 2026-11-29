import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// Live mod: sunucuda paylaşılan anahtar yok, her kullanıcı kendi fal anahtarını kullanır.
// Bu dosyadaki testler ağa çıkmaz (anahtarsız işler fal'a gönderilmeden başarısız olur).
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'live';

const { eq } = await import('drizzle-orm');
const { falKeySchema, generationRequestSchema } = await import('../../../shared/schemas');
const { db, runMigrations } = await import('../../db/client');
const { campaigns, generations, projects, users } = await import('../../db/schema');
const { HttpError } = await import('../../lib/http-error');
const { enqueueCampaignGeneration, tick } = await import('../generation.service');
const { clearUserFalKey, providerForProject, providerForUser, setUserFalKey } = await import('./user-key');

const FAKE_KEY = '00000000-0000-0000-0000-000000000000:abcdef0123456789';
const emptyRestaurant = {
  id: 'r', name: 'R', description: null, cuisine: null, logoUrl: null, coverImageUrl: null, address: null, phone: null,
  openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const isKeyRequired = (err: unknown) => err instanceof HttpError && err.code === 'FAL_KEY_REQUIRED';

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects)
    .values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant: emptyRestaurant })
    .run();
  db.insert(campaigns).values({ id: 'c1', projectId: 'p1', title: 'Hafta sonu' }).run();
});

beforeEach(() => {
  clearUserFalKey('u1');
  db.delete(generations).run();
});

const enqueueImage = () =>
  enqueueCampaignGeneration({
    project: db.select().from(projects).where(eq(projects.id, 'p1')).get()!,
    campaign: db.select().from(campaigns).where(eq(campaigns.id, 'c1')).get()!,
    kind: 'image',
    request: generationRequestSchema.parse({ mode: 'normal', themeId: 'minimal-studio' }),
  });

test('without a personal key, live mode has no provider for the user', () => {
  assert.throws(() => providerForUser('u1'), isKeyRequired);
  assert.throws(() => providerForProject('p1'), isKeyRequired);
});

test('a generation is not queued until the user adds a fal key', () => {
  assert.throws(enqueueImage, isKeyRequired);
  assert.equal(db.select().from(generations).all().length, 0);
});

test('the key is stored encrypted, exposed only as a hint, and used for a live provider', () => {
  const user = setUserFalKey('u1', FAKE_KEY);
  assert.equal(user.falApiKeyHint, '••••6789');
  assert.ok(user.falApiKeyEnc && !user.falApiKeyEnc.includes(FAKE_KEY));

  const provider = providerForUser('u1');
  assert.equal(provider.mode, 'live');
  assert.equal(providerForProject('p1'), provider, 'the same key reuses the cached client');

  const replaced = setUserFalKey('u1', `${FAKE_KEY}ff`);
  assert.notEqual(providerForUser('u1'), provider, 'a new key gets a new client');
  assert.equal(replaced.falApiKeyHint, '••••89ff');
});

test('removing the key fails queued work without calling fal', async () => {
  setUserFalKey('u1', FAKE_KEY);
  const gen = enqueueImage();
  clearUserFalKey('u1');

  await tick();
  const row = db.select().from(generations).where(eq(generations.id, gen.id)).get()!;
  assert.equal(row.status, 'failed');
  assert.match(row.error ?? '', /fal API key/);
});

test('fal keys must look like <key_id>:<key_secret>', () => {
  assert.ok(falKeySchema.safeParse({ falApiKey: ` ${FAKE_KEY} ` }).success);
  assert.ok(!falKeySchema.safeParse({ falApiKey: 'abcdef0123456789' }).success);
  assert.ok(!falKeySchema.safeParse({ falApiKey: 'abc def:0123456789' }).success);
});
