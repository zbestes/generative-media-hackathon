import assert from 'node:assert/strict';
import { test } from 'node:test';

for (const name of [
  'FAL_MODEL_PRODUCT_IMAGE', 'FAL_MODEL_CAMPAIGN_IMAGE', 'FAL_MODEL_CAMPAIGN_VIDEO', 'FAL_MODEL_VIDEO_AUDIO',
  'FAL_MODEL_SOCIAL_IMAGE', 'FAL_MODEL_SOCIAL_VIDEO', 'FAL_MODEL_BRAND_CONCEPT', 'FAL_MODEL_BRAND_MOCKUP',
]) process.env[name] = '';
process.env.FAL_KEY = '';

const { costTable, estimateGeneration, estimatePipeline } = await import('./cost');
const { getCatalogModel } = await import('../config/models');
const { getPipeline } = await import('../pipelines/registry');

/**
 * Maliyet evali (belgelenmiş fiyatlardan, canlı çağrı yok). Her ürünün tek çalıştırması için bütçe tavanı:
 * varsayılan model daha pahalı bir modele çevrilirse ya da en düşük çözünürlük ayarı kaybolursa test kırılır ve
 * değişiklik bilinçli bir karar olur. Tavanlar 2026-11-28 fiyatlarının üst sınırına göre.
 */
const BUDGET_USD: Record<string, number> = {
  menu_photo: 0.08,
  campaign_image: 0.08,
  campaign_video: 0.26,
  instagram_post: 0.08,
  instagram_story: 0.08,
  instagram_reels: 0.34,
  ad_video: 0.34,
};
const BRAND_BUDGET_USD = 0.25;

test('every product has a documented price, under its budget at the default 5 seconds', () => {
  for (const row of costTable()) {
    assert.ok(Number.isFinite(row.high), `${row.id}: ${row.note}`);
    const budget = BUDGET_USD[row.id] ?? BRAND_BUDGET_USD;
    assert.ok(row.high <= budget, `${row.id}: up to $${row.high} over the $${budget} budget (${row.note})`);
  }
});

test('reference-to-video charges nothing extra for up to four reference images, as documented', () => {
  assert.equal(estimateGeneration({ kind: 'social_video', referenceImages: 4 }).high, 0.25);
  assert.equal(estimateGeneration({ kind: 'social_video', referenceImages: 6 }).high, 0.291);
});

test('the reference-to-video model never receives more than its four free reference images', () => {
  const model = getCatalogModel('minimax-h3-max-ref2v')!;
  const input = model.buildInput({
    prompt: 'p', aspectRatio: '9:16', imageUrl: 'https://x/0.jpg',
    referenceImageUrls: ['https://x/1.jpg', 'https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg', 'https://x/5.jpg'],
  });
  assert.equal((input.reference_image_urls as string[]).length, 4);
  assert.equal(model.maxImages, 4, 'enqueue trims references to the same number, so prompt numbers match');
});

test('a 10-second clip doubles the video cost, and switching to Kling would break the budget', () => {
  const reels = getPipeline('instagram_reels')!;
  assert.ok(estimatePipeline(reels, { durationSec: 10 }).high > estimatePipeline(reels).high + 0.24);
  const kling = getCatalogModel('kling-v3-pro-i2v')!;
  assert.ok(estimateGeneration({ kind: 'social_video', model: kling }).high > BUDGET_USD.instagram_reels);
});

test('GPT Image uses low quality and low reasoning unless the image carries text', () => {
  const gpt = getCatalogModel('gpt-image-2.6-sunburst-edit')!;
  const plain = gpt.buildInput({ prompt: 'p', aspectRatio: '4:5', imageUrl: 'https://x/a.jpg' });
  assert.equal(plain.quality, 'low');
  assert.equal(plain.reasoning_effort, 'low');
  const text = gpt.buildInput({ prompt: 'p', aspectRatio: '4:5', imageUrl: 'https://x/a.jpg', textInImage: true });
  assert.equal(text.quality, 'medium');
  assert.equal(text.reasoning_effort, 'high');
});
