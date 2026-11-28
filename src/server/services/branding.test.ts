import assert from 'node:assert/strict';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';

const { brandingBriefSchema } = await import('../../shared/schemas');
const { db, runMigrations } = await import('../db/client');
const { assets, generations, products, projects, users } = await import('../db/schema');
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
  db.insert(products)
    .values([
      { id: 'dish', projectId: 'p1', feastProductId: 'f1', name: 'Kruvasan', feastImageUrl: 'https://cdn.example/kruvasan.jpg' },
      { id: 'nophoto', projectId: 'p1', feastProductId: 'f2', name: 'Çay' },
    ])
    .run();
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
  assert.ok(keep.includes("Image 1 is the restaurant's logo. Place it unchanged (same shapes, lettering, proportions and colors)"));

  // Logo dışındaki ürünlerde "yeniden tasarla" yok sayılır: logo her zaman korunur.
  const cupRedesign = buildBrandingPrompt({ restaurant, brief: brief({ redesignLogo: true }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(cupRedesign.includes('Place it unchanged'));

  const logoKeep = buildBrandingPrompt({ restaurant, brief: brief({ item: 'logo' }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(logoKeep.startsWith("Brand presentation page of a restaurant's existing logo"));
  assert.ok(logoKeep.includes('No text apart from what is inside the logo'));

  const logoRedesign = buildBrandingPrompt({ restaurant, brief: brief({ item: 'logo', redesignLogo: true }), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(logoRedesign.startsWith('Professional logo design'));
  assert.ok(logoRedesign.includes('create a refreshed version that keeps its recognisable essence'));
});

test('texts are listed by role, verbatim, without a sample letter list', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief({ slogan: 'Ateşin tadı', texts: 'Afiyet olsun! · Moda, İstanbul', colors: ['#7A1F1F', '#F2E6D0'] }),
    stage: 'concept', references: [], hasSourceImage: false,
  });
  assert.ok(prompt.includes('Render these Turkish texts exactly as written, character for character and without translating, and no other text:'));
  assert.ok(prompt.includes('\nBrand name: "Köz Ocakbaşı"'), 'without a logo the name is written');
  assert.ok(prompt.includes('\nSlogan: "Ateşin tadı"'));
  assert.ok(prompt.includes('\nText: "Afiyet olsun! · Moda, İstanbul"'));
  assert.ok(prompt.includes('The logo is a simple wordmark of the brand name'));
  assert.ok(prompt.includes('Colors: deep red (#7A1F1F) as the main color, cream (#F2E6D0) as an accent'));
  assert.ok(!prompt.includes('ç, ğ'), 'the letter list could be printed on the design');
  assert.ok(!prompt.includes('..'), 'no doubled full stops');

  // Logo verilince marka adı ayrıca yazdırılmaz (logonun içinde).
  const withLogo = buildBrandingPrompt({ restaurant, brief: brief(), stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false });
  assert.ok(!withLogo.includes('Brand name:'));
  assert.ok(withLogo.includes('No text apart from what is inside the logo'));
});

test('a business card carries its contact block on the back and a menu its lines', () => {
  const card = buildBrandingPrompt({
    restaurant,
    brief: brief({
      item: 'business_card',
      fields: { personName: 'Ayşe Yılmaz', personTitle: 'Kurucu Şef', phone: '+90 532 418 27 63', instagram: '@kozocakbasi' },
    }),
    stage: 'concept', references: [ref('logo', 'l')], hasSourceImage: false,
  });
  assert.ok(card.includes('the front and the back of the card side by side'));
  assert.ok(card.includes('on the card front, centred'));
  assert.ok(card.includes('Back, name: "Ayşe Yılmaz"\nBack, title: "Kurucu Şef"\nBack, phone: "+90 532 418 27 63"\nBack, Instagram: "@kozocakbasi"'));
  assert.ok(!card.includes('Back, address'), 'empty fields are left out');

  const menu = buildBrandingPrompt({
    restaurant,
    brief: brief({ item: 'menu', fields: { menuTitle: 'Günün Menüsü', menuItems: 'Mercimek Çorbası — 95 ₺\n\n  İçli Köfte — 160 ₺  ' } }),
    stage: 'concept', references: [], hasSourceImage: false,
  });
  assert.ok(menu.includes('Menu title: "Günün Menüsü"\nMenu line: "Mercimek Çorbası — 95 ₺"\nMenu line: "İçli Köfte — 160 ₺"'));
});

test('text fields are validated against the chosen item', () => {
  const parse = (overrides: Record<string, unknown>) => brandingBriefSchema.safeParse({ item: 'business_card', style: 'minimal', brandName: 'K', ...overrides });
  assert.ok(parse({ fields: { phone: '+90 216 000 00 00' } }).success);
  assert.ok(!parse({ fields: { menuItems: 'Çorba' } }).success, 'menu lines do not belong on a card');
  assert.ok(!parse({ fields: { phone: 'x'.repeat(31) } }).success);
  const nineLines = Array.from({ length: 9 }, (_, i) => `Yemek ${i + 1}`).join('\n');
  assert.ok(!parse({ item: 'menu', fields: { menuItems: nineLines } }).success, 'at most 8 menu lines');
});

test('item answers become an English specification and pick the surface treatment', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief({ answers: { cupSize: 'cup_large', material: 'kraft' }, pattern: 'pattern_traditional', logoPlacement: 'place_repeat' }),
    stage: 'mockup', references: [], hasSourceImage: false,
  });
  assert.ok(prompt.startsWith('Photorealistic commercial product photo of a branded takeaway cup'));
  assert.ok(prompt.includes('Details: a large 16 oz cup; made of natural brown kraft paper'));
  assert.ok(prompt.includes('repeated as a pattern across the surface, wrapping around the cylindrical cup'));
  assert.ok(prompt.includes('Graphics: traditional Turkish motifs'));

  const apron = buildBrandingPrompt({
    restaurant, brief: brief({ item: 'uniform', answers: { garment: 'apron', material: 'denim', decoration: 'deco_embroidery' } }),
    stage: 'mockup', references: [ref('logo', 'l')], hasSourceImage: false,
  });
  assert.ok(apron.includes('as raised satin-stitch embroidery'));
  assert.ok(!apron.includes('Graphics:'), 'no filler line when there is no pattern');

  const neon = buildBrandingPrompt({
    restaurant, brief: brief({ item: 'signage', slogan: 'Ateşin tadı', answers: { signType: 'neon_sign', material: 'neon' } }),
    stage: 'mockup', references: [], hasSourceImage: false,
  });
  assert.ok(neon.includes('as neon tube lettering'));
  assert.ok(!neon.includes('Ateşin tadı'), 'neon signs carry the brand name only');
});

test('a mockup made from a concept only places that concept on the product', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief({ colors: ['#7A1F1F'], slogan: 'Ateşin tadı' }), stage: 'mockup',
    references: [ref('logo', 'l'), ref('inspiration', 'i')], hasSourceImage: true,
  });
  assert.ok(prompt.includes('Image 1 is the approved artwork for this item. Apply it exactly as designed'));
  assert.ok(prompt.includes('Wherever the brand name appears, it reads exactly "Köz Ocakbaşı". Add no other text or graphics'));
  for (const repeated of ['Image 2', 'Style:', 'Colors:', 'Slogan:', 'Graphics:']) {
    assert.ok(!prompt.includes(repeated), `"${repeated}" makes the model redesign the concept`);
  }
});

test('Seedream references images as figures', () => {
  const prompt = buildBrandingPrompt({
    restaurant, brief: brief(), stage: 'concept', references: [ref('logo', 'l'), ref('inspiration', 'i')], hasSourceImage: false,
    modelKey: 'seedream-5-pro-edit',
  });
  assert.ok(prompt.includes("Figure 1 is the restaurant's logo"));
  assert.ok(prompt.includes('Figure 2 is a design the owner likes'));
  assert.ok(!prompt.includes('Image 1'));
});

test('hex colors get a readable name', async () => {
  const { colorName } = await import('./color-names');
  assert.equal(colorName('#7A1F1F'), 'deep red');
  assert.equal(colorName('#F2E6D0'), 'cream');
  assert.equal(colorName('#FFFFFF'), 'white');
  assert.equal(colorName('#1F2A55'), 'navy blue');
});

test('logos are flattened onto a contrasting plain background and cropped tight', async () => {
  const { normalizeLogo } = await import('./brand-logo');
  const sharp = (await import('sharp')).default;
  // Şeffaf zeminde beyaz logo: beyaz zemine oturtulsa kaybolurdu.
  const whiteOnTransparent = await sharp({ create: { width: 400, height: 400, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50" fill="#fff"/></svg>'), top: 50, left: 50 }])
    .png()
    .toBuffer();
  const out = await normalizeLogo(whiteOnTransparent);
  const meta = await sharp(out).metadata();
  const corner = await sharp(out).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  assert.ok(corner[0] < 80, 'dark background behind a white logo');
  assert.ok(meta.width! > meta.height!, 'cropped to the 2:1 logo, not the square canvas');
  assert.ok(Math.max(meta.width!, meta.height!) <= 1024);

  // Renkli logo beyaza oturur.
  const colored = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="40" fill="#7A1F1F"/></svg>'), top: 10, left: 10 }])
    .png()
    .toBuffer();
  const coloredCorner = await sharp(await normalizeLogo(colored)).extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
  assert.ok(coloredCorner[0] > 240 && coloredCorner[1] > 240, 'white background behind a colored logo');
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
  assert.equal(concept.modelKey, 'nano-banana-2-edit', 'a cup uses its benchmark winner');
  assert.equal(concept.request.mode === 'advanced' && concept.request.aspectRatio, '4:5');
  assert.deepEqual(concept.references?.map((r) => r.id), ['feast-logo', 'liked']);
  assert.ok(concept.prompt.includes("Image 1 is the restaurant's logo"));
  assert.ok(concept.prompt.includes('Image 2 is a design the owner likes'));
  assert.equal(concept.request.mode === 'advanced' && concept.request.detail, 'standard');

  assert.throws(
    () => enqueueBrandingGeneration({ project, brief: withRefs, stage: 'mockup', sourceGenerationId: concept.id }),
    (err) => err instanceof HttpError && err.code === 'GENERATION_NOT_READY',
  );
  db.update(generations).set({ status: 'completed', outputPath: 'generated/p1/concept.png', mimeType: 'image/png' }).run();
  const mockup = enqueueBrandingGeneration({
    project, brief: withRefs, stage: 'mockup', sourceGenerationId: concept.id, restaurantLogo: await snapshotRestaurantLogo(project),
  });
  assert.equal(mockup.kind, 'brand_mockup');
  assert.equal(mockup.modelKey, 'nano-banana-2-edit');
  assert.equal(mockup.sourceImage, 'generated/p1/concept.png');
  assert.equal(mockup.references, null, 'only the concept goes to the mockup model');
  assert.ok(!mockup.prompt.includes('Image 2'));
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

test('each item defaults to its benchmark winner and the owner can pick another model', async () => {
  const project = db.select().from(projects).get()!;
  const { BRANDING_DEFAULT_MODEL, BRANDING_MODEL_SCORES } = await import('../../shared/branding-models');
  for (const [item, key] of Object.entries(BRANDING_DEFAULT_MODEL)) {
    const scores = Object.values(BRANDING_MODEL_SCORES[item as keyof typeof BRANDING_MODEL_SCORES]).map((s) => s.score);
    assert.equal(BRANDING_MODEL_SCORES[item as keyof typeof BRANDING_MODEL_SCORES][key].score, Math.max(...scores), `${item} default has the top score`);
  }

  const logo = enqueueBrandingGeneration({ project, brief: brief({ item: 'logo' }), stage: 'concept' });
  assert.equal(logo.modelKey, 'gpt-image-2-edit');
  assert.equal(logo.request.mode === 'advanced' && logo.request.modelKey, undefined, 'not an explicit choice: falls back to text-to-image without images');

  const picked = enqueueBrandingGeneration({ project, brief: brief({ modelKey: 'krea-3-edit', references: [{ role: 'inspiration', type: 'asset', id: 'liked' }] }), stage: 'concept' });
  assert.equal(picked.modelKey, 'krea-3-edit');
  assert.ok(picked.prompt.includes('<image-1> is a design the owner likes'), 'Krea names images <image-N>');

  const { regenerate } = await import('./generation.service');
  assert.equal(regenerate(picked, project).modelKey, 'krea-3-edit', 'regenerating keeps the chosen model');

  assert.throws(
    () => enqueueBrandingGeneration({ project, brief: brief({ modelKey: 'kling-v3-pro-t2v' }), stage: 'concept' }),
    (err) => err instanceof HttpError && err.code === 'MODEL_NOT_ALLOWED',
  );
});

test('menu photos and earlier designs can be used as references; models with few inputs keep the logo first', () => {
  const project = db.select().from(projects).get()!;
  db.insert(generations)
    .values({ id: 'oldlogo', projectId: 'p1', kind: 'brand_concept', mode: 'advanced', request: { mode: 'advanced', prompt: 'p', references: [], aspectRatio: '1:1', useSourceImage: false }, prompt: 'p', status: 'completed', outputPath: 'generated/p1/old.png', mimeType: 'image/png' })
    .run();
  const refs = [
    { role: 'inspiration', type: 'asset', id: 'liked' },
    { role: 'brand_design', type: 'product', id: 'dish' },
    { role: 'inspiration', type: 'asset', id: 'liked' },
    { role: 'logo', type: 'generation', id: 'oldlogo' },
  ];
  const gen = enqueueBrandingGeneration({ project, brief: brief({ modelKey: 'grok-imagine-edit', references: refs }), stage: 'concept' });
  assert.deepEqual(gen.references?.map((r) => r.id), ['liked', 'dish', 'oldlogo'], 'Grok takes 3 images: the logo is kept, the second inspiration dropped, order unchanged');
  assert.ok(gen.prompt.includes("Image 3 is the restaurant's logo"));
  assert.ok(!gen.prompt.includes('Image 4'));

  const kling = enqueueBrandingGeneration({ project, brief: brief({ item: 'uniform', references: [{ role: 'logo', type: 'generation', id: 'oldlogo' }] }), stage: 'mockup' });
  assert.equal(kling.modelKey, 'kling-o3-image-edit');
  assert.ok(kling.prompt.includes("@Image1 is the restaurant's logo"));

  assert.throws(
    () => enqueueBrandingGeneration({ project, brief: brief({ references: [{ role: 'inspiration', type: 'product', id: 'nophoto' }] }), stage: 'concept' }),
    (err) => err instanceof HttpError && err.code === 'SOURCE_MUST_BE_IMAGE',
  );
});
