import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü, mock fal ve mock feast ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';
process.env.FEAST_API_MODE = 'mock';

const { eq } = await import('drizzle-orm');
const { generationRequestSchema } = await import('../../shared/schemas');
const { db, runMigrations } = await import('../db/client');
const { generations, products, projects, users } = await import('../db/schema');
const { encrypt } = await import('../lib/crypto');
const { absMediaPath, writeMedia } = await import('../lib/storage');
const { syncProjectFromFeast } = await import('./project.service');
const { deleteGeneration } = await import('./generation.service');
const { HttpError } = await import('../lib/http-error');

const emptyRestaurant = {
  id: 'r', name: 'R', description: null, cuisine: null, logoUrl: null, coverImageUrl: null, address: null, phone: null,
  openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects)
    .values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: encrypt('mock-key'), feastApiKeyHint: 'h', restaurant: emptyRestaurant })
    .run();
});

beforeEach(() => {
  db.delete(products).run();
});

const project = () => db.select().from(projects).where(eq(projects.id, 'p1')).get()!;
const productRows = () => db.select().from(products).where(eq(products.projectId, 'p1')).all();

function insertProduct(id: string, feastProductId: string, feastMenuId: number) {
  db.insert(products).values({ id, projectId: 'p1', feastProductId, feastMenuId, name: id }).run();
}

async function insertGeneration(id: string, productId: string, createdAt: Date, status: 'completed' | 'running' = 'completed') {
  const outputPath = status === 'completed' ? `generated/p1/${id}.svg` : null;
  if (outputPath) await writeMedia(outputPath, '<svg/>');
  db.insert(generations)
    .values({
      id,
      projectId: 'p1',
      productId,
      kind: 'product_image',
      mode: 'normal',
      request: generationRequestSchema.parse({ mode: 'normal', themeId: 'minimal-studio' }),
      prompt: 'p',
      status,
      outputPath,
      createdAt,
    })
    .run();
  return outputPath;
}

test('sync deletes products that are no longer on the feast menu, with their generated files', async () => {
  insertProduct('keep', 'prd_1', 1);
  insertProduct('gone', 'prd_999', 1);
  const output = await insertGeneration('g-gone', 'gone', new Date());

  await syncProjectFromFeast(project());

  const rows = productRows();
  assert.ok(rows.some((p) => p.id === 'keep'), 'the product still on the menu stays');
  assert.ok(!rows.some((p) => p.id === 'gone'), 'the removed product is deleted');
  assert.equal(rows.length, 6, 'one row per mock feast product');
  assert.equal(db.select().from(generations).where(eq(generations.id, 'g-gone')).get(), undefined);
  assert.equal(existsSync(absMediaPath(output!)), false);
});

test('sync matches products by menu id too: the same item id in another menu is removed', async () => {
  insertProduct('other-menu', 'prd_1', 2);
  await syncProjectFromFeast(project());
  assert.ok(!productRows().some((p) => p.id === 'other-menu'));
});

test('sync keeps legacy rows saved without a menu id and links them to their menu', async () => {
  insertProduct('legacy', 'prd_2', 0);
  await insertGeneration('g-legacy', 'legacy', new Date());

  await syncProjectFromFeast(project());

  const legacy = productRows().find((p) => p.id === 'legacy');
  assert.equal(legacy?.feastMenuId, 1);
  assert.equal(productRows().filter((p) => p.feastProductId === 'prd_2').length, 1, 'no duplicate row');
  assert.ok(db.select().from(generations).where(eq(generations.id, 'g-legacy')).get());
});

test('deleting the selected generation keeps the product and selects the newest remaining one', async () => {
  insertProduct('dish', 'prd_1', 1);
  await insertGeneration('old', 'dish', new Date(1_000));
  await insertGeneration('mid', 'dish', new Date(2_000));
  const output = await insertGeneration('new', 'dish', new Date(3_000));
  db.update(products).set({ selectedGenerationId: 'new' }).where(eq(products.id, 'dish')).run();

  await deleteGeneration(db.select().from(generations).where(eq(generations.id, 'new')).get()!);

  const dish = productRows().find((p) => p.id === 'dish');
  assert.ok(dish, 'the product is not deleted');
  assert.equal(dish.selectedGenerationId, 'mid');
  assert.equal(existsSync(absMediaPath(output!)), false);
});

test('deleting a generation that is not selected leaves the selection alone', async () => {
  insertProduct('dish', 'prd_1', 1);
  await insertGeneration('a', 'dish', new Date(1_000));
  await insertGeneration('b', 'dish', new Date(2_000));
  db.update(products).set({ selectedGenerationId: 'b' }).where(eq(products.id, 'dish')).run();

  await deleteGeneration(db.select().from(generations).where(eq(generations.id, 'a')).get()!);

  assert.equal(productRows().find((p) => p.id === 'dish')?.selectedGenerationId, 'b');
});

test('a generation in progress cannot be deleted', async () => {
  insertProduct('dish', 'prd_1', 1);
  await insertGeneration('busy', 'dish', new Date(), 'running');
  const gen = db.select().from(generations).where(eq(generations.id, 'busy')).get()!;
  await assert.rejects(deleteGeneration(gen), (err) => err instanceof HttpError && err.code === 'GENERATION_IN_PROGRESS');
  assert.ok(db.select().from(generations).where(eq(generations.id, 'busy')).get());
});

test('a campaign image goes to feast as the composed creative with its text, not the clean photo', async () => {
  const sharp = (await import('sharp')).default;
  const { toFeastMedia } = await import('./project.service');
  // Temiz fotoğraf mavi, kreatif kırmızı: feast'e giden WebP'nin rengi hangisinin gönderildiğini söyler.
  await writeMedia('generated/p/clean.png', await sharp({ create: { width: 960, height: 1200, channels: 3, background: '#0000ff' } }).png().toBuffer());
  await writeMedia('generated/p/creative.jpg', await sharp({ create: { width: 1200, height: 896, channels: 3, background: '#ff0000' } }).jpeg().toBuffer());
  const gen = { kind: 'campaign_image', mimeType: 'image/png', outputPath: 'generated/p/clean.png', composedPath: 'generated/p/creative.jpg' } as Parameters<typeof toFeastMedia>[0];
  const media = await toFeastMedia(gen);
  assert.equal(media.localPath, absMediaPath('generated/p/creative.jpg'));
  const { width, height } = await sharp(media.webp).metadata();
  assert.deepEqual([width, height], [1200, 896]);
  const { dominant } = await sharp(media.webp).stats();
  assert.ok(dominant.r > 200 && dominant.b < 60, 'the red creative was sent, not the blue clean photo');
  const clean = await toFeastMedia({ ...gen, composedPath: null });
  assert.equal(clean.localPath, absMediaPath('generated/p/clean.png'), 'without a creative (advanced mode) the clean image goes, fitted to the card');
});
