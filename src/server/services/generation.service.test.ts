import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_KEY = '';
// Yerel .env'deki model seçimleri bu testi etkilemesin: varsayılan video modeli (MiniMax H3 Max) beklenir.
// Metinden video yolunu sınamak için kampanya videosu MiniMax H3 Max text-to-video'ya sabitlenir (varsayılan reference-to-video).
process.env.FAL_MODEL_CAMPAIGN_VIDEO = 'minimax-h3-max-t2v';
process.env.FAL_MODEL_VIDEO_AUDIO = '';

const { eq } = await import('drizzle-orm');
const { generationRequestSchema } = await import('../../shared/schemas');
const { db, runMigrations } = await import('../db/client');
const { campaigns, generations, products, projects, users } = await import('../db/schema');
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

test('a text-only, silent video model gets a full scene prompt, not an "animate the image" one', () => {
  const project = db.select().from(projects).where(eq(projects.id, 'p1')).get()!;
  db.insert(generations)
    .values({
      id: 'img1', projectId: 'p1', campaignId: 'c1', kind: 'campaign_image', mode: 'normal',
      request: generationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood' }),
      prompt: 'p', status: 'completed', outputPath: 'generated/p1/img1.png', modelId: 'mock/x',
    })
    .run();
  db.update(campaigns).set({ selectedImageGenerationId: 'img1' }).where(eq(campaigns.id, 'c1')).run();
  const campaign = db.select().from(campaigns).where(eq(campaigns.id, 'c1')).get()!;

  const gen = enqueueCampaignGeneration({
    project, campaign, kind: 'video', request: generationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood' }),
  });
  db.update(campaigns).set({ selectedImageGenerationId: null }).where(eq(campaigns.id, 'c1')).run();

  // Varsayılan MiniMax H3 Max görsel almaz: prompt görsele atıf yapmamalı, sahneyi kendisi anlatmalı.
  assert.equal(gen.modelKey, 'minimax-h3-max-t2v');
  assert.equal(gen.sourceImage, null);
  assert.ok(!gen.prompt.includes('provided image'), gen.prompt);
  assert.ok(gen.prompt.includes('weathered oak farmhouse table'), 'the theme describes the scene');
  // H3 Max text-to-video ses üretmez (canlı denemede -90 dB) ve ayrı ses modeli yok: ses tarifi prompt'a girmez.
  assert.ok(!gen.prompt.includes('Sound:'), gen.prompt);
});

test('a text-only video model gets featured dishes by name, never as an Image it cannot see', () => {
  const project = db.select().from(projects).where(eq(projects.id, 'p1')).get()!;
  const campaign = db.select().from(campaigns).where(eq(campaigns.id, 'c1')).get()!;
  db.insert(products).values({ id: 'd1', projectId: 'p1', feastProductId: 'f1', name: 'Adana Kebap', sourceImagePath: 'assets/p1/adana.png' }).run();
  const request = generationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood', references: [{ type: 'product', id: 'd1' }] });

  const video = enqueueCampaignGeneration({ project, campaign, kind: 'video', request });
  assert.ok(video.prompt.includes('Adana Kebap'), video.prompt);
  assert.ok(!video.prompt.includes('Image 1'), video.prompt);

  // Görsel modeli (GPT Image 2.6 Edit) fotoğrafı alır: numarası ve amacıyla anılır.
  const image = enqueueCampaignGeneration({ project, campaign, kind: 'image', request });
  assert.ok(image.prompt.includes("Adana Kebap (Image 1). Image 1 is a photo of the restaurant's real dish"), image.prompt);
});
