import assert from 'node:assert/strict';
import { test } from 'node:test';

for (const name of [
  'FAL_MODEL_PRODUCT_IMAGE', 'FAL_MODEL_CAMPAIGN_IMAGE', 'FAL_MODEL_CAMPAIGN_VIDEO', 'FAL_MODEL_VIDEO_AUDIO',
  'FAL_MODEL_SOCIAL_IMAGE', 'FAL_MODEL_SOCIAL_VIDEO', 'FAL_MODEL_BRAND_CONCEPT', 'FAL_MODEL_BRAND_MOCKUP',
]) process.env[name] = '';
process.env.FAL_API_MODE = 'mock';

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
  // 2026-11-28: creative engineer döngüsü (2 konsept, en fazla 2 düzeltme, görsel başına 2 eleştiri çağrısı) ve feast'in
  // 1200 px uzun kenarı için 960x1200 üretim; en kötü durum $0.226 (ölçülen eleştiri çağrısı $0.00057).
  campaign_image: 0.25,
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

test('reference-to-video charges for reference tokens past the shared 4,096 pool, by image shape', () => {
  // fal fiyat tablosu (minimax/h3-max/reference-to-video): kare 1.024, 3:4 1.376, 9:16 1.824 token; fazlası $0.02 / 1k.
  const video = (referenceImages: number, referenceShape: '1:1' | '3:4' | '9:16') =>
    estimateGeneration({ kind: 'social_video', referenceImages, referenceShape }).high;
  assert.equal(video(4, '1:1'), 0.25);
  assert.equal(video(5, '1:1'), 0.2705);
  assert.equal(video(3, '3:4'), 0.2506);
  assert.equal(video(4, '3:4'), 0.2782);
  assert.equal(video(4, '9:16'), 0.314);
});

test('the reference-to-video model never receives more than four reference images', () => {
  const model = getCatalogModel('minimax-h3-max-ref2v')!;
  const input = model.buildInput({
    prompt: 'p', aspectRatio: '9:16', imageUrl: 'https://x/0.jpg',
    referenceImageUrls: ['https://x/1.jpg', 'https://x/2.jpg', 'https://x/3.jpg', 'https://x/4.jpg', 'https://x/5.jpg'],
  });
  assert.equal((input.reference_image_urls as string[]).length, 4);
  assert.equal(model.maxImages, 4, 'enqueue trims references to the same number, so prompt numbers match');
});

test('a 10-second clip doubles the output cost, the reference surcharge is charged once, and Kling would break the budget', () => {
  const reels = getPipeline('instagram_reels')!;
  assert.ok(estimatePipeline(reels, { durationSec: 10 }).high > estimatePipeline(reels).high + 0.24);
  // Belge örneği: 5 kare referans, 10 sn 480p = $0.50 + $0.02048 (ek ücret istek başına bir kez).
  assert.equal(estimateGeneration({ kind: 'social_video', referenceImages: 5, referenceShape: '1:1', durationSec: 10 }).high, 0.5205);
  const kling = getCatalogModel('kling-v3-pro-i2v')!;
  assert.ok(estimateGeneration({ kind: 'social_video', model: kling }).high > BUDGET_USD.instagram_reels);
});

test('video prices follow the current fal pricing pages', () => {
  const t2v = getCatalogModel('minimax-h3-max-t2v')!;
  assert.equal(estimateGeneration({ kind: 'social_video', model: t2v }).high, 0.25, 'H3 text-to-video $0.05/s at 480p since 2026-11-16');
  const kling = getCatalogModel('kling-v3-pro-i2v')!;
  assert.equal(estimateGeneration({ kind: 'social_video', model: kling, withAudio: false }).high, 0.56, 'Kling 3.0 Pro $0.112/s, audio off');
  assert.equal(estimateGeneration({ kind: 'social_video', model: kling, withAudio: true }).high, 0.84, 'Kling 3.0 Pro $0.168/s, audio on');
});

test('GPT Image cost uses the documented output price per size and counts reasoning tokens', () => {
  // fal tablosu (openai/gpt-image-2.6/sunburst/edit): 1024x1536 low $0.01992 (960x1200 için üst tahmin), 1024x1024 low $0.02469.
  const portrait = estimateGeneration({ kind: 'campaign_image', referenceImages: 0, aspectRatio: '4:5' });
  const square = estimateGeneration({ kind: 'campaign_image', referenceImages: 0, aspectRatio: '1:1' });
  assert.ok(portrait.low >= 0.01992, `portrait low ${portrait.low}`);
  assert.ok(square.low >= 0.02469, `square low ${square.low}`);
  // Üst sınır: belge örneğindeki 1.000 metin çıktısı tokenı (reasoning dahil) $10 / 1M.
  assert.equal(Number((portrait.high - portrait.low).toFixed(4)), 0.01);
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
