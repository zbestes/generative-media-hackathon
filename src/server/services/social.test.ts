import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { before, beforeEach, test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';
for (const name of ['FAL_MODEL_SOCIAL_IMAGE', 'FAL_MODEL_SOCIAL_VIDEO']) process.env[name] = '';

const { eq } = await import('drizzle-orm');
const { socialBriefSchema } = await import('../../shared/schemas');
const { SOCIAL_MUSIC, SOCIAL_STYLES } = await import('../../shared/social');
const { db, runMigrations } = await import('../db/client');
const { assets, generations, projects, users } = await import('../db/schema');
const { buildSocialPrompt } = await import('./prompts');
const { enqueueSocialGeneration } = await import('./generation.service');
const { HttpError } = await import('../lib/http-error');

const restaurant = {
  id: 'r', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: null, coverImageUrl: null, address: null,
  phone: null, openingHours: [], menuTheme: { primaryColor: '#d7263d', secondaryColor: '#111111', fontFamily: null, style: null },
  socials: {},
};

const brief = (overrides: Record<string, unknown> = {}) =>
  socialBriefSchema.parse({ format: 'instagram_post', goal: 'product_promo', style: 'premium', ...overrides });

const ref = (role: 'product' | 'logo' | 'venue' | 'brand', id: string) => ({
  role, type: 'asset' as const, id, label: `${id}.png`, description: null, media: `assets/${id}.png`, mimeType: 'image/png',
});

before(() => {
  runMigrations();
  db.insert(users).values({ id: 'u1', email: 'a@b.c', name: 'Aa', passwordHash: 'x' }).run();
  db.insert(projects)
    .values({ id: 'p1', userId: 'u1', name: 'P', feastApiKeyEnc: 'v1:x', feastApiKeyHint: 'h', restaurant })
    .run();
  for (const id of ['dish', 'logo']) {
    db.insert(assets).values({ id, projectId: 'p1', kind: 'image', name: `${id}.png`, path: `assets/p1/${id}.png`, mimeType: 'image/png', size: 1 }).run();
  }
  db.insert(assets).values({ id: 'clip', projectId: 'p1', kind: 'video', name: 'clip.mp4', path: 'assets/p1/clip.mp4', mimeType: 'video/mp4', size: 1 }).run();
});

beforeEach(() => {
  db.delete(generations).run();
});

test('the Turkish headline is kept verbatim and the model is told to keep Turkish letters', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief({ headline: 'Şimdi açığız: İskender günü!' }), output: 'image', references: [], referencesAsMedia: true, animatesImage: false,
  });
  assert.ok(prompt.startsWith('A real photograph for an Instagram feed post of a restaurant, 4:5 portrait'));
  assert.ok(prompt.includes('top third of the frame kept calm and uncluttered for the headline'));
  assert.ok(prompt.includes('Scene: shot at 45°, the dish is the hero and fills most of the frame'), 'the scene owns the camera angle');
  assert.ok(prompt.includes('Light and styling: warm, low candle-like light on a dark marble table'), 'premium style is a concrete photo direction');
  assert.ok(!/eye-level|from directly above/.test(prompt.slice(prompt.indexOf('Light and styling'))), 'the style adds no competing angle');
  assert.ok(!prompt.includes('art director'), 'no abstract meta wording');
  assert.ok(prompt.includes('"Şimdi açığız: İskender günü!"'));
  assert.ok(prompt.includes('ç, ğ, ı, İ, ö, ş and ü'));
  assert.ok(prompt.includes('elegant serif type'), 'typography follows the chosen style');
  assert.ok(prompt.includes("the restaurant's brand colors, red and black"), 'brand colors from the feast menu theme, in words');
  assert.ok(!prompt.includes('#'), 'no hex codes (models render them as text)');
  assert.ok(!prompt.includes('Köz Ocakbaşı'), 'no restaurant name (models render it as text)');
  assert.ok(!prompt.includes('..'), 'no doubled full stops');
});

test('without a headline the image is asked to stay text-free, except for an uploaded logo', () => {
  const noLogo = buildSocialPrompt({ restaurant, brief: brief(), output: 'image', references: [], referencesAsMedia: true, animatesImage: false });
  assert.ok(noLogo.includes('no text, letters or numbers, and no logos or watermarks'));
  const withLogo = buildSocialPrompt({
    restaurant, brief: brief(), output: 'image', references: [ref('logo', 'l')], referencesAsMedia: true, animatesImage: false,
  });
  assert.ok(withLogo.includes('apart from the provided logo'));
});

test('references are numbered in order and described by their role', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief(), output: 'image',
    references: [ref('product', 'a'), ref('logo', 'b'), ref('product', 'c'), ref('venue', 'd')],
    referencesAsMedia: true, animatesImage: false,
  });
  assert.ok(prompt.includes("Image 1 and Image 3 are the exact dishes from the restaurant's menu: keep each one's plating, garnish, sauce and serveware unchanged"));
  assert.ok(prompt.includes("Image 2 is the restaurant's logo"));
  assert.ok(prompt.includes("Image 4 is the restaurant's own dining room"));
  assert.ok(prompt.indexOf('Image 1') < prompt.indexOf('Scene:'), 'references come before the scene');
  assert.ok(!prompt.includes('.png'), 'uploaded file names never reach the prompt');
});

test('owner notes are passed in Turkish without quotes and story frames keep the UI safe zones free', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief({ format: 'instagram_story', highlight: 'Közde patlıcan', extra: 'Ramazan için "iftar" havası' }),
    output: 'image', references: [], referencesAsMedia: true, animatesImage: false,
  });
  assert.ok(prompt.includes('Instagram Story of a restaurant, 9:16'));
  assert.ok(!prompt.includes('for the headline'), 'no empty headline area without a headline');
  assert.ok(prompt.includes('top and bottom eighth kept free'));
  assert.ok(prompt.includes('described in Turkish (a description, not text to show): Közde patlıcan'));
  assert.ok(prompt.includes("Ramazan için 'iftar' havası"));
  // Çift tırnak yalnızca görsele yazılacak başlık içindir; başlık yoksa prompt'ta hiç olmamalı.
  assert.ok(!prompt.includes('"'), 'owner notes are never quoted, so the model does not draw them as text');
});

test('a video animated from its cover keeps the text still and carries camera, duration and music', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief({ format: 'instagram_reels', headline: 'Yeni', video: { durationSec: 10, camera: 'orbit', music: 'traditional' } }),
    output: 'video', references: [], referencesAsMedia: false, animatesImage: true,
  });
  assert.ok(prompt.startsWith('Animate the provided image into a 10-second vertical Instagram Reels video'));
  assert.ok(prompt.includes('text and logo stay sharp, still and perfectly legible'));
  // Yazılı kapakta tam orbit yazıyı büker: kamera yalnızca hafif kayar.
  assert.ok(prompt.includes('a hint of parallax rather than a full orbit'));
  assert.ok(prompt.includes('rather than only a slow zoom'));
  assert.ok(prompt.includes('The movement has slow, graceful pacing'));
  assert.ok(prompt.includes('stay the same as in the image'), 'the cover keeps its sharpness and light');
  assert.ok(prompt.includes('oud and saz'));
  assert.ok(!prompt.includes('"Yeni"'), 'the video does not redraw the headline');
});

test('silent videos get no sound direction', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief({ format: 'ad_video', video: { music: 'none' } }), output: 'video', references: [], referencesAsMedia: false, animatesImage: true,
  });
  assert.ok(!prompt.includes('Sound:'));
});

test('a post is queued as a social image with the format ratio and the references in order', () => {
  const gen = enqueueSocialGeneration({
    project: db.select().from(projects).get()!,
    brief: brief({ references: [{ role: 'logo', type: 'asset', id: 'logo' }, { role: 'product', type: 'asset', id: 'dish' }] }),
    output: 'image',
  });
  assert.equal(gen.kind, 'social_image');
  assert.equal(gen.modelKey, 'nano-banana-2.1-edit');
  assert.equal(gen.request.mode === 'advanced' && gen.request.aspectRatio, '4:5');
  assert.deepEqual(gen.references?.map((r) => r.id), ['logo', 'dish']);
  assert.equal(gen.productId, null);
  assert.equal(gen.campaignId, null);
});

test('a reels video is an action clip from the dish and venue photos, without the logo or any text', () => {
  const prompt = buildSocialPrompt({
    restaurant,
    brief: brief({ format: 'instagram_reels', goal: 'restaurant_promo', headline: 'Yeni', video: { durationSec: 10, camera: 'auto', music: 'upbeat' } }),
    output: 'video', references: [ref('product', 'a'), ref('venue', 'b')], referencesAsMedia: true, animatesImage: false,
  });
  assert.ok(prompt.startsWith('A 10-second vertical Instagram Reels video'));
  assert.ok(prompt.includes('on a modern phone, like a genuine Reel'));
  assert.ok(prompt.includes("Image 1 is the exact dish from the restaurant's menu"));
  assert.ok(prompt.includes("Image 2 is the restaurant's own dining room"));
  // Senaryo: mekâna giriş kancası, masaya gelen yemek, paylaşım.
  assert.ok(prompt.includes('Shot 1, the hook, fills the first two seconds: a point-of-view walk through the front door'));
  assert.ok(prompt.includes('Shot 2: a waiter sets a freshly made dish down'));
  assert.ok(prompt.includes('Shot 3, the payoff: friends at the table laugh'));
  assert.ok(prompt.includes('The camera is handheld like a phone'), 'auto camera on Reels is handheld');
  assert.ok(prompt.includes('No on-screen text, captions, subtitles, logos or watermarks'));
  assert.ok(!prompt.includes('"Yeni"'), 'the headline goes on the cover, never into the video');
});

test('a reels video and its cover are queued independently; the video skips the logo', () => {
  const project = db.select().from(projects).get()!;
  const reels = brief({
    format: 'instagram_reels',
    references: [{ role: 'logo', type: 'asset', id: 'logo' }, { role: 'product', type: 'asset', id: 'dish' }],
    video: { music: 'none' },
  });
  const cover = enqueueSocialGeneration({ project, brief: reels, output: 'image' });
  assert.equal(cover.kind, 'social_image');
  assert.equal(cover.request.mode === 'advanced' && cover.request.aspectRatio, '9:16');
  assert.deepEqual(cover.references?.map((r) => r.id), ['logo', 'dish'], 'the cover keeps the logo');

  const video = enqueueSocialGeneration({ project, brief: reels, output: 'video' });
  assert.equal(video.kind, 'social_video');
  assert.equal(video.modelKey, 'minimax-h3-max-ref2v');
  assert.equal(video.sourceImage, null);
  assert.deepEqual(video.references?.map((r) => r.id), ['dish'], 'no logo in the video');
  assert.ok(video.prompt.includes("Image 1 is the exact dish from the restaurant's menu"));
  // Bitmiş video yazıları hattan: başlık yok, yemek adı bilinmiyor → amacın varsayılan kancası; bitiş kartı restoran.
  assert.deepEqual(video.videoOptions, {
    durationSec: 5,
    withAudio: false,
    overlay: { hook: 'Bu uzamayı görmelisin', endCard: 'Köz Ocakbaşı', endCardColor: '#d7263d' },
  });
  assert.equal(cover.videoOptions, null, 'the cover image has no video finishing');
});

test('with an image-to-video model the video can still start from the completed cover', () => {
  const project = db.select().from(projects).get()!;
  const reels = brief({ format: 'instagram_reels', video: { music: 'none' } });
  const cover = enqueueSocialGeneration({ project, brief: reels, output: 'image' });
  assert.throws(
    () => enqueueSocialGeneration({ project, brief: reels, output: 'video', sourceGenerationId: cover.id }),
    (err) => err instanceof HttpError && err.code === 'GENERATION_NOT_READY',
  );
  db.update(generations).set({ status: 'completed', outputPath: 'generated/p1/cover.png', mimeType: 'image/png' }).run();
  const video = enqueueSocialGeneration({ project, brief: reels, output: 'video', sourceGenerationId: cover.id });
  assert.equal(video.sourceImage, 'generated/p1/cover.png');
  assert.equal(video.references, null);
  assert.ok(video.prompt.startsWith('Animate the provided image'));
});

test('image formats cannot produce a video and references must be images', () => {
  const project = db.select().from(projects).get()!;
  assert.throws(
    () => enqueueSocialGeneration({ project, brief: brief(), output: 'video' }),
    (err) => err instanceof HttpError && err.code === 'VALIDATION_ERROR',
  );
  assert.throws(
    () => enqueueSocialGeneration({ project, brief: brief({ references: [{ role: 'brand', type: 'asset', id: 'clip' }] }), output: 'image' }),
    (err) => err instanceof HttpError && err.code === 'SOURCE_MUST_BE_IMAGE',
  );
});

test('a text-to-video social clip leaves the aspect ratio to the model field', () => {
  const prompt = buildSocialPrompt({
    restaurant, brief: brief({ format: 'ad_video', adRatio: '16:9' }), output: 'video', references: [], referencesAsMedia: false, animatesImage: false,
  });
  assert.ok(!prompt.includes('16:9'), prompt);
  assert.ok(prompt.includes('The hook happens in the very first second'));
  // Tek çekimde kesme yok: "whip pan into the cut" yalnızca iki çekimli videoda.
  assert.ok(prompt.includes('The camera moves smoothly on a gimbal') && !prompt.includes('cut'), prompt);
});

test('only a social image with a headline is marked as carrying text', () => {
  const project = db.select().from(projects).get()!;
  const withHeadline = enqueueSocialGeneration({ project, brief: brief({ headline: 'Yeni' }), output: 'image' });
  assert.equal(withHeadline.request.mode === 'advanced' && withHeadline.request.textInImage, true);
  const without = enqueueSocialGeneration({ project, brief: brief(), output: 'image' });
  assert.equal(without.request.mode === 'advanced' && without.request.textInImage, false);
});

test('a video never names more reference images than the model receives', () => {
  const project = db.select().from(projects).get()!;
  const many = brief({
    format: 'instagram_reels',
    references: Array.from({ length: 6 }, () => ({ role: 'product' as const, type: 'asset' as const, id: 'dish' })),
    video: { music: 'none' },
  });
  const video = enqueueSocialGeneration({ project, brief: many, output: 'video' });
  // Varsayılan H3 Max reference-to-video yalnızca 4 ücretsiz referans görsel alır.
  assert.equal(video.references?.length, 4);
  assert.ok(video.prompt.includes('Image 4') && !video.prompt.includes('Image 5'), video.prompt);
});

test('a special day post gets the scene of the chosen day, without greeting text', () => {
  const build = (overrides: Record<string, unknown>, output: 'image' | 'video' = 'image') =>
    buildSocialPrompt({ restaurant, brief: brief(overrides), output, references: [], referencesAsMedia: true, animatesImage: false });

  const ramadan = build({ goal: 'special_day', occasion: 'ramadan' });
  assert.ok(ramadan.includes('The occasion is Ramadan: an iftar table at sunset with dates'));
  assert.ok(ramadan.includes('with no greeting text anywhere'));
  assert.ok(ramadan.indexOf('Scene:') < ramadan.indexOf('The occasion is Ramadan'), 'the occasion refines the scene');

  const reel = build({ goal: 'special_day', occasion: 'new_year', format: 'instagram_reels', video: { durationSec: 10 } }, 'video');
  assert.ok(reel.includes("The occasion is New Year's Eve"));

  assert.ok(!build({ goal: 'special_day', occasion: 'other' }).includes('The occasion is'), '"other" leaves it to the owner notes');
  assert.ok(!build({ goal: 'product_promo', occasion: 'birthday' }).includes('The occasion is'), 'ignored for other goals');
});

test('every style gives its own concrete light in images and its own look in videos', () => {
  const imageLines = new Set<string>();
  for (const style of SOCIAL_STYLES) {
    const prompt = buildSocialPrompt({ restaurant, brief: brief({ style }), output: 'image', references: [], referencesAsMedia: true, animatesImage: false });
    const line = prompt.match(/Light and styling: [^.]*/)?.[0];
    assert.ok(line, `${style} has a light and styling line`);
    imageLines.add(line);
  }
  assert.equal(imageLines.size, SOCIAL_STYLES.length, 'no two styles share the same photo direction');
  const flash = buildSocialPrompt({ restaurant, brief: brief({ style: 'flash' }), output: 'image', references: [], referencesAsMedia: true, animatesImage: false });
  assert.ok(flash.includes('direct on-camera flash at night'));
});

test('every music choice becomes its own sound line; silence adds none', () => {
  const lines = new Set<string>();
  for (const music of SOCIAL_MUSIC) {
    const prompt = buildSocialPrompt({
      restaurant, brief: brief({ format: 'instagram_reels', video: { music } }), output: 'video', references: [], referencesAsMedia: false, animatesImage: false,
    });
    const sound = prompt.match(/Sound: [^.]*/)?.[0];
    if (music === 'none') assert.equal(sound, undefined);
    else {
      assert.ok(sound, `${music} has a sound line`);
      lines.add(sound);
    }
  }
  assert.equal(lines.size, SOCIAL_MUSIC.length - 1);
});

test('video options: every combination keeps the prompt rules, and each option changes the prompt', async () => {
  const { SOCIAL_ANIMATIONS, SOCIAL_CASTS, SOCIAL_EDITS } = await import('../../shared/social');
  for (const animation of SOCIAL_ANIMATIONS) for (const edit of SOCIAL_EDITS) for (const cast of SOCIAL_CASTS) {
    for (const slowMotion of [false, true]) for (const durationSec of [5, 10] as const) {
      const label = `${animation} ${edit} ${cast} slow=${slowMotion} ${durationSec}s`;
      const prompt = buildSocialPrompt({
        restaurant, brief: brief({ format: 'instagram_reels', video: { durationSec, animation, edit, cast, slowMotion } }),
        output: 'video', references: [ref('product', 'a')], referencesAsMedia: true, animatesImage: false,
      });
      assert.ok(!prompt.includes('"') && !prompt.includes('—') && !/[[\]]/.test(prompt), `${label}: quotes, em dash or brackets`);
      assert.ok(/first (second|two seconds)/.test(prompt), `${label}: no hook in the first second`);
      assert.ok(prompt.includes('No on-screen text'), `${label}: video may draw text`);
      assert.ok(!/\b(9:16|16:9|1:1|4:5)\b/.test(prompt), `${label}: aspect ratio in a video prompt`);
      assert.equal(prompt.includes('smooth slow motion'), slowMotion, `${label}: slow motion line`);
      if (animation === 'real') assert.ok(prompt.includes('looks like real footage'), label);
      else {
        assert.ok(!prompt.includes('looks like real footage') && !prompt.includes('real creator footage'), `${label}: realism rules removed for animation`);
      }
      if (cast === 'food_only') {
        assert.ok(prompt.includes('no people, no faces and no hands'), label);
        assert.ok(!prompt.includes('genuine, delighted reaction') && !prompt.includes('point-of-view walk'), `${label}: people edits skipped`);
      }
      if (cast === 'hands') assert.ok(prompt.includes('no faces are shown'), label);
    }
  }
  const one = buildSocialPrompt({ restaurant, brief: brief({ format: 'instagram_reels', video: { durationSec: 10, edit: 'one_take' } }), output: 'video', references: [], referencesAsMedia: false, animatesImage: false });
  assert.ok(one.includes('One continuous shot') && !one.includes('Shot 2'), 'one take has no cuts even at 10 s');
  const fast = buildSocialPrompt({ restaurant, brief: brief({ format: 'instagram_reels', video: { durationSec: 5, edit: 'fast_cuts' } }), output: 'video', references: [], referencesAsMedia: false, animatesImage: false });
  assert.ok(fast.includes('Three quick shots') && fast.includes('a second or two'), 'fast cuts even at 5 s');
});

test('an animated reel gets an animated cover, its own negative prompt and the preset hook', () => {
  const project = db.select().from(projects).get()!;
  const reels = brief({ format: 'instagram_reels', video: { animation: 'claymation', edit: 'first_bite', music: 'none' } });
  const cover = buildSocialPrompt({ restaurant, brief: reels, output: 'image', references: [], referencesAsMedia: true, animatesImage: false });
  assert.ok(cover.startsWith('A single still frame used as the cover'));
  assert.ok(cover.includes('sculpted from colorful plasticine'));
  assert.ok(!cover.includes('never plastic'), 'the photo realism line is dropped for animated covers');

  const video = enqueueSocialGeneration({ project, brief: reels, output: 'video' });
  assert.ok(video.request.mode === 'advanced' && !video.request.negativePrompt?.includes('cartoon'), 'animation is not forbidden by the negative prompt');
  assert.ok(video.prompt.includes('Everything builds to the first bite'));

  const real = enqueueSocialGeneration({ project, brief: brief({ format: 'instagram_reels', video: { music: 'none' } }), output: 'video' });
  assert.ok(real.request.mode === 'advanced' && real.request.negativePrompt?.includes('cartoon style'), 'real footage keeps the shared negative prompt');
});

test('an animated video first gets a text-free style keyframe, then keeps that look as Image 1', () => {
  const project = db.select().from(projects).get()!;
  const clay = brief({
    format: 'instagram_reels', headline: 'Yeni', video: { animation: 'claymation', music: 'none' },
    references: [{ role: 'logo', type: 'asset', id: 'logo' }, { role: 'product', type: 'asset', id: 'dish' }],
  });

  const keyframe = enqueueSocialGeneration({ project, brief: clay, output: 'keyframe' });
  assert.equal(keyframe.kind, 'social_image');
  assert.ok(keyframe.prompt.startsWith('A single still frame that sets the look of a short restaurant video'));
  assert.ok(keyframe.prompt.includes('sculpted from colorful plasticine'));
  assert.ok(keyframe.prompt.includes('no text, letters or numbers, and no logos'), 'no headline and no logo on the style frame');
  assert.ok(!keyframe.prompt.includes('"'));
  assert.deepEqual(keyframe.references?.map((r) => r.id), ['dish'], 'the logo is left out');
  assert.equal(keyframe.request.mode === 'advanced' && keyframe.request.textInImage, false);

  assert.throws(
    () => enqueueSocialGeneration({ project, brief: clay, output: 'video', styleFrameId: keyframe.id }),
    (err) => err instanceof HttpError && err.code === 'GENERATION_NOT_READY',
  );
  db.update(generations).set({ status: 'completed', outputPath: 'generated/p1/key.png', mimeType: 'image/png' }).where(eq(generations.id, keyframe.id)).run();
  const video = enqueueSocialGeneration({ project, brief: clay, output: 'video', styleFrameId: keyframe.id });
  assert.equal(video.references?.[0]?.id, keyframe.id, 'the style frame is sent first');
  assert.deepEqual(video.request.mode === 'advanced' && video.request.references.map((r) => r.type), ['generation', 'asset']);
  assert.ok(video.prompt.includes('Image 1 is the style frame for this animation'));
  assert.ok(video.prompt.includes("Image 2 is the exact dish from the restaurant's menu"), 'the dish photo follows the style frame');
  assert.ok((video.references?.length ?? 0) <= 4, 'within the free H3 reference images');
});

test('style keyframes are only for animated video formats', () => {
  const project = db.select().from(projects).get()!;
  const code = (fn: () => unknown) => {
    try { fn(); return null; } catch (err) { return err instanceof HttpError ? err.code : String(err); }
  };
  assert.equal(code(() => enqueueSocialGeneration({ project, brief: brief({ format: 'instagram_reels' }), output: 'keyframe' })), 'VALIDATION_ERROR');
  assert.equal(code(() => enqueueSocialGeneration({ project, brief: brief({ format: 'instagram_post' }), output: 'keyframe' })), 'VALIDATION_ERROR');
});

test('the video end card follows the owner: restaurant name, own text, logo or nothing', () => {
  const project = db.select().from(projects).get()!;
  const endCardOf = (video: Record<string, unknown>, references: unknown[] = []) =>
    enqueueSocialGeneration({ project, brief: brief({ format: 'instagram_reels', references, video: { music: 'none', ...video } }), output: 'video' })
      .videoOptions?.overlay;
  assert.equal(endCardOf({})?.endCard, 'Köz Ocakbaşı', 'default stays the feast restaurant name');
  assert.equal(endCardOf({ endCard: 'none' })?.endCard, null);
  assert.equal(endCardOf({ endCard: 'custom', endCardText: '@reklamsal' })?.endCard, '@reklamsal');
  const logo = endCardOf({ endCard: 'logo' }, [{ role: 'logo', type: 'asset', id: 'logo' }]);
  assert.equal(logo?.endCard, null);
  assert.equal(logo?.endCardLogo, 'assets/p1/logo.png');
  const missing = endCardOf({ endCard: 'logo' });
  assert.equal(missing?.endCard, null, 'no logo uploaded: nothing at the end, never the wrong name');
  assert.equal(missing?.endCardLogo, null);
});
