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
const { campaigns, generations, projects, users } = await import('../db/schema');
const { mediaProvider } = await import('./fal/provider');
const { enqueueCampaignGeneration, tick } = await import('./generation.service');
const { HttpError } = await import('../lib/http-error');

const original = { status: mediaProvider.status.bind(mediaProvider) };
const emptyRestaurant = {
  id: 'r', name: 'R', description: null, cuisine: null, logoUrl: null, coverImageUrl: null, address: null, phone: null,
  openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects)
    .values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant: emptyRestaurant })
    .run();
  db.insert(campaigns).values({ id: 'c1', projectId: 'p1', title: 'Hafta sonu' }).run();
});

beforeEach(() => {
  mediaProvider.status = original.status;
  db.delete(generations).run();
});

function insertRunning(id: string) {
  db.insert(generations)
    .values({
      id,
      projectId: 'p1',
      kind: 'product_image',
      mode: 'normal',
      request: generationRequestSchema.parse({ mode: 'normal', themeId: 'minimal-studio' }),
      prompt: 'p',
      status: 'running',
      modelId: 'mock/product_image',
      falRequestId: 'req-1',
      startedAt: new Date(),
    })
    .run();
}
const load = (id: string) => db.select().from(generations).where(eq(generations.id, id)).get()!;

test('a transient provider error keeps the job running and counts the attempt', async () => {
  insertRunning('g1');
  mediaProvider.status = async () => {
    throw new Error('ECONNRESET');
  };
  await tick();
  const gen = load('g1');
  assert.equal(gen.status, 'running');
  assert.equal(gen.attempts, 1);
  assert.equal(gen.error, null);
});

test('the attempt counter resets once the provider answers again', async () => {
  insertRunning('g1');
  mediaProvider.status = async () => {
    throw Object.assign(new Error('bad gateway'), { status: 502 });
  };
  await tick();
  await tick();
  assert.equal(load('g1').attempts, 2);
  mediaProvider.status = async () => 'IN_PROGRESS';
  await tick();
  const gen = load('g1');
  assert.equal(gen.attempts, 0);
  assert.equal(gen.status, 'running');
});

test('repeated transient errors eventually fail the job', async () => {
  insertRunning('g1');
  mediaProvider.status = async () => {
    throw Object.assign(new Error('rate limited'), { status: 429 });
  };
  for (let i = 0; i < 7; i += 1) await tick();
  assert.equal(load('g1').status, 'running');
  await tick();
  const gen = load('g1');
  assert.equal(gen.status, 'failed');
  assert.equal(gen.error, 'rate limited');
});

test('a permanent provider error fails at once, without retrying', async () => {
  insertRunning('g1');
  mediaProvider.status = async () => {
    throw Object.assign(new Error('content policy violation'), { status: 422 });
  };
  await tick();
  const gen = load('g1');
  assert.equal(gen.status, 'failed');
  assert.equal(gen.attempts, 0);
});

test('a timed out job fails at once', async () => {
  insertRunning('g1');
  db.update(generations).set({ startedAt: new Date(Date.now() - 21 * 60 * 1000) }).where(eq(generations.id, 'g1')).run();
  await tick();
  assert.equal(load('g1').status, 'failed');
});

test('a prompt over the model limit is rejected before it is queued', () => {
  const project = db.select().from(projects).where(eq(projects.id, 'p1')).get()!;
  const campaign = db.select().from(campaigns).where(eq(campaigns.id, 'c1')).get()!;
  const request = (length: number) =>
    generationRequestSchema.parse({ mode: 'advanced', prompt: 'x'.repeat(length), modelKey: 'kling-o3-pro-v2v-edit' });

  assert.throws(
    () => enqueueCampaignGeneration({ project, campaign, kind: 'video', request: request(2600) }),
    (err) => err instanceof HttpError && err.code === 'PROMPT_TOO_LONG',
  );
  assert.equal(db.select().from(generations).all().length, 0, 'nothing is queued');

  const queued = enqueueCampaignGeneration({ project, campaign, kind: 'video', request: request(200) });
  assert.equal(queued.status, 'queued');
});
