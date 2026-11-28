import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_KEY = '';
for (const name of ['FAL_MODEL_BRAND_CONCEPT', 'FAL_MODEL_BRAND_MOCKUP']) process.env[name] = '';

const { brandingBriefSchema } = await import('../../shared/schemas');
const { db, runMigrations } = await import('../db/client');
const { assets, generations, projects, users } = await import('../db/schema');
const { buildBrandingPrompt } = await import('./prompts');
const { enqueueBrandingGeneration } = await import('./generation.service');
const { snapshotRestaurantLogo } = await import('./brand-logo');
const { absMediaPath } = await import('../lib/storage');
const { HttpError } = await import('../lib/http-error');

const logoSvg = '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="18" fill="#7C2D12"/></svg>';
const restaurant = {
  id: 'r', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: `data:image/svg+xml;utf8,${encodeURIComponent(logoSvg)}`,
  coverImageUrl: null, address: null, phone: null, openingHours: [],
  menuTheme: { primaryColor: '#7C2D12', secondaryColor: null, fontFamily: null, style: null }, socials: {},
};

const brief = (overrides: Record<string, unknown> = {}) =>
  brandingBriefSchema.parse({ item: 'cup', style: 'premium', brandName: 'Köz Ocakbaşı', ...overrides });

const ref = (role: 'logo' | 'brand_design' | 'inspiration', id: string) => ({
  role, type: 'asset' as const, id, label: `${id}.png`, description: null, media: `assets/${id}.png`, mimeType: 'image/png',
});

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects)
    .values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant })
    .run();
  db.insert(assets).values({ id: 'liked', projectId: 'p1', kind: 'image', name: 'liked.png', path: 'assets/p1/liked.png', mimeType: 'image/png', size: 1 }).run();
});

beforeEach(() => {
  db.delete(generations).run();
});

test('item answers are validated against the chosen item', () => {
  assert.ok(brandingBriefSchema.safeParse({ item: 'cup', style: 'minimal', brandName: 'K', answers: { cupSize: 'cup_large' } }).success);
  assert.ok(!brandingBriefSchema.safeParse({ item: 'cup', style: 'minimal', brandName: 'K', answers: { cupSize: 'pizza_box' } }).success);
  assert.ok(!brandingBriefSchema.safeParse({ item: 'cup', style: 'minimal', brandName: 'K', answers: { garment: 'apron' } }).success);
  assert.ok(!brandingBriefSchema.safeParse({ item: 'other', style: 'minimal', brandName: 'K' }).success, '"other" needs a description');
});

test('an existing logo is reproduced unchanged unless a redesign is asked for', () => {
  const keep = buildBrandingPrompt({ restaurant, brief: brief(), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(keep.includes("Image 1 is the restaurant's existing logo: reproduce it exactly as it is"));
  assert.ok(keep.includes('do not redraw, restyle or reinterpret it'));

  // Logo dışındaki ürünlerde "yeniden tasarla" yok sayılır: logo her zaman korunur.
  const cupRedesign = buildBrandingPrompt({ restaurant, brief: brief({ redesignLogo: true }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(cupRedesign.includes('reproduce it exactly as it is'));

  const logoKeep = buildBrandingPrompt({ restaurant, brief: brief({ item: 'logo' }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(logoKeep.startsWith("A clean brand presentation of the restaurant's existing logo"));

  const logoRedesign = buildBrandingPrompt({ restaurant, brief: brief({ item: 'logo', redesignLogo: true }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(logoRedesign.startsWith('A professional logo design'));
  assert.ok(logoRedesign.includes('create a refreshed version that keeps its recognisable essence'));
});

test('brand name, slogan and texts are kept verbatim in Turkish', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief({ slogan: 'Ateşin tadı', texts: 'Afiyet olsun! · Moda, İstanbul', colors: ['#7C2D12', '#F5E6D3'] }),
    stage: 'concept', references: [], hasSourceImage: false,
  });
  assert.ok(prompt.includes('The brand name is "Köz Ocakbaşı"; spell it exactly like this'));
  assert.ok(prompt.includes('"Ateşin tadı" appears exactly as written'));
  assert.ok(prompt.includes('"Afiyet olsun! · Moda, İstanbul"'));
  assert.ok(prompt.includes('Brand colors: #7C2D12, #F5E6D3'));
  assert.ok(prompt.includes('set as a simple wordmark of the brand name'), 'without a logo the name is the mark');
  assert.ok(prompt.includes('not a print-ready production file'));
  assert.ok(!prompt.includes('..'), 'no doubled full stops');
});

test('item answers and common choices become an English specification', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief({ answers: { cupSize: 'cup_large', material: 'kraft' }, pattern: 'pattern_traditional', logoPlacement: 'place_repeat' }),
    stage: 'mockup', references: [], hasSourceImage: false,
  });
  assert.ok(prompt.startsWith('A photorealistic product mockup of a branded takeaway cup'));
  assert.ok(prompt.includes('Specification: a large 16 oz cup; made of natural brown kraft paper'));
  assert.ok(prompt.includes('Logo placement: the logo repeats as a pattern'));
  assert.ok(prompt.includes('traditional Turkish motifs'));
});

test('a mockup made from a concept applies that exact design and numbers references after it', () => {
  const prompt = buildBrandingPrompt({ restaurant, brief: brief(), stage: 'mockup', references: [ref('logo', 'l')], hasSourceImage: true });
  assert.ok(prompt.includes('Image 1 is the approved design artwork for this item'));
  assert.ok(prompt.includes("Image 2 is the restaurant's existing logo"));
});

test('the feast logo (SVG data URL) is snapshotted as a PNG reference', async () => {
  const project = db.select().from(projects).get()!;
  const logo = await snapshotRestaurantLogo(project);
  assert.equal(logo.mimeType, 'image/png');
  assert.ok(logo.media && existsSync(absMediaPath(logo.media)));
});

test('concept and mockup are queued with their own kinds and default models', async () => {
  const project = db.select().from(projects).get()!;
  const withRefs = brief({
    references: [{ role: 'logo', type: 'restaurant_logo', id: 'feast' }, { role: 'inspiration', type: 'asset', id: 'liked' }],
  });
  const concept = enqueueBrandingGeneration({ project, brief: withRefs, stage: 'concept', restaurantLogo: await snapshotRestaurantLogo(project) });
  // Marka adı yazıya dökülür: GPT Image medium kalite ve yüksek planlamayla çizer.
  assert.equal(concept.request.mode === 'advanced' && concept.request.textInImage, true);
  assert.equal(concept.kind, 'brand_concept');
  assert.equal(concept.modelKey, 'gpt-image-2.6-sunburst-edit');
  assert.equal(concept.request.mode === 'advanced' && concept.request.aspectRatio, '4:5');
  assert.deepEqual(concept.references?.map((r) => r.id), ['feast-logo', 'liked']);
  assert.ok(concept.prompt.includes("Image 1 is the restaurant's existing logo"));
  assert.ok(concept.prompt.includes('Image 2 is a design the owner likes'));

  assert.throws(
    () => enqueueBrandingGeneration({ project, brief: withRefs, stage: 'mockup', sourceGenerationId: concept.id }),
    (err) => err instanceof HttpError && err.code === 'GENERATION_NOT_READY',
  );
  db.update(generations).set({ status: 'completed', outputPath: 'generated/p1/concept.png', mimeType: 'image/png' }).run();
  const mockup = enqueueBrandingGeneration({
    project, brief: withRefs, stage: 'mockup', sourceGenerationId: concept.id, restaurantLogo: await snapshotRestaurantLogo(project),
  });
  assert.equal(mockup.kind, 'brand_mockup');
  assert.equal(mockup.modelKey, 'nano-banana-pro-edit');
  assert.equal(mockup.sourceImage, 'generated/p1/concept.png');
});

test('the feast logo reference fails clearly when it was not resolved', () => {
  const project = db.select().from(projects).get()!;
  assert.throws(
    () => enqueueBrandingGeneration({ project, brief: brief({ references: [{ role: 'logo', type: 'restaurant_logo', id: 'feast' }] }), stage: 'concept' }),
    (err) => err instanceof HttpError && err.code === 'NO_RESTAURANT_LOGO',
  );
});

test('every branding choice has an English prompt phrase and TR/EN labels', async () => {
  const { BRANDING_ITEM_QUESTIONS, BRANDING_COLOR_PREFERENCES, BRANDING_LOGO_PLACEMENTS, BRANDING_PATTERNS } = await import('../../shared/branding');
  const { BRANDING_CHOICE_PROMPT } = await import('./prompts');
  const { tr } = await import('../../client/i18n/tr');
  const { en } = await import('../../client/i18n/en');
  const questions = Object.values(BRANDING_ITEM_QUESTIONS).flatMap((q) => Object.keys(q));
  const choices = [
    ...Object.values(BRANDING_ITEM_QUESTIONS).flatMap((q) => Object.values(q).flat()),
    ...BRANDING_COLOR_PREFERENCES, ...BRANDING_LOGO_PLACEMENTS, ...BRANDING_PATTERNS,
  ];
  for (const id of choices) {
    assert.ok(BRANDING_CHOICE_PROMPT[id], `prompt phrase for ${id}`);
    assert.ok((tr.branding.choices as Record<string, string>)[id], `tr label for ${id}`);
    assert.ok((en.branding.choices as Record<string, string>)[id], `en label for ${id}`);
  }
  for (const q of [...questions, 'colorPreference', 'logoPlacement', 'pattern']) {
    assert.ok((tr.branding.questions as Record<string, string>)[q], `tr question ${q}`);
  }
});
