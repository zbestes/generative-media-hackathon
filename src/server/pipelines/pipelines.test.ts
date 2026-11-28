import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRANDING_ITEMS } from '../../shared/branding';
import { SOCIAL_FORMATS } from '../../shared/social';
import { GENERATION_KINDS } from '../../shared/types';
import { resolveOverlay } from './overlay';
import { PIPELINES, PIPELINE_STAGES, campaignVideoPipeline, getPipeline, socialPipeline } from './registry';

test('every content format has its own pipeline: menu, campaign, each social format and each branding item', () => {
  const ids = PIPELINES.map((pipeline) => pipeline.id);
  assert.equal(new Set(ids).size, ids.length, 'ids are unique');
  for (const id of ['menu_photo', 'campaign_image', 'campaign_video']) assert.ok(getPipeline(id), id);
  for (const format of SOCIAL_FORMATS) assert.equal(socialPipeline(format).id, format);
  for (const item of BRANDING_ITEMS) assert.ok(getPipeline(`brand_${item}`), item);
  // Her üretim türü en az bir hatta kullanılıyor.
  for (const kind of GENERATION_KINDS) assert.ok(PIPELINES.some((pipeline) => pipeline.kinds.includes(kind)), kind);
});

test('stages are known, video pipelines end with the overlay, image pipelines never do', () => {
  for (const pipeline of PIPELINES) {
    for (const stage of pipeline.stages) assert.ok(PIPELINE_STAGES.includes(stage), `${pipeline.id}: ${stage}`);
    const makesVideo = pipeline.kinds.some((kind) => kind === 'campaign_video' || kind === 'social_video');
    assert.equal(pipeline.stages.at(-1) === 'finish_overlay', makesVideo, pipeline.id);
    assert.equal(pipeline.overlay !== null, makesVideo, pipeline.id);
    assert.ok(pipeline.aspectRatios.length > 0 && pipeline.rules.length > 0, pipeline.id);
  }
});

test('Reels and ad videos make a cover first, then the video; the ad offers three placements', () => {
  assert.deepEqual(socialPipeline('instagram_reels').kinds, ['social_image', 'social_video']);
  assert.deepEqual(socialPipeline('ad_video').aspectRatios, ['9:16', '1:1', '16:9']);
  assert.deepEqual(getPipeline('brand_signage')?.aspectRatios, ['16:9']);
});

const restaurant = { name: 'Köz Ocakbaşı', primaryColor: '#d7263d' };

test('the owner headline wins over the hook template, and the end card is the restaurant', () => {
  const overlay = resolveOverlay({ rule: socialPipeline('instagram_reels').overlay!, restaurant, headline: 'Yeni menü burada', goal: 'product_promo', hookType: 'sizzle_asmr', dish: 'Adana' });
  assert.deepEqual(overlay, { hook: 'Yeni menü burada', endCard: 'Köz Ocakbaşı', endCardColor: '#d7263d' });
});

test('without a headline the trending hook template is filled with the dish', () => {
  const overlay = resolveOverlay({ rule: socialPipeline('instagram_reels').overlay!, restaurant, goal: 'product_promo', hookType: 'sizzle_asmr', dish: 'Adana' });
  assert.equal(overlay.hook, 'Sesini açın: Adana');
});

test('a template that needs an unknown dish name is skipped for the next one, never printed half-filled', () => {
  // sizzle_asmr şablonu yemek adı ister; amaç varsayılanı food_pull istemez.
  const overlay = resolveOverlay({ rule: socialPipeline('instagram_reels').overlay!, restaurant, goal: 'product_promo', hookType: 'sizzle_asmr', dish: null });
  assert.equal(overlay.hook, 'Bu uzamayı görmelisin');
  assert.ok(!overlay.hook?.includes('{dish}'));
});

test('campaign videos use the campaign name; a bad brand color falls back to the dark card', () => {
  const overlay = resolveOverlay({ rule: campaignVideoPipeline().overlay!, restaurant: { name: 'Köz', primaryColor: 'red' }, campaignTitle: 'Hafta sonu' });
  assert.deepEqual(overlay, { hook: 'Hafta sonu', endCard: 'Köz', endCardColor: null });
});

test('long text is cut to fit the frame', () => {
  const overlay = resolveOverlay({ rule: campaignVideoPipeline().overlay!, restaurant, campaignTitle: 'x'.repeat(100) });
  assert.equal(overlay.hook?.length, 60);
});
