import assert from 'node:assert/strict';
import { test } from 'node:test';

// env.ts import anında okunur: yerel .env'deki FAL_MODEL_* değerleri bu testi etkilemesin
// (loadEnvFile tanımlı bir değişkenin üstüne yazmaz; boş değer "tanımsız" sayılır).
for (const name of [
  'FAL_MODEL_PRODUCT_IMAGE',
  'FAL_MODEL_CAMPAIGN_IMAGE',
  'FAL_MODEL_CAMPAIGN_VIDEO',
  'FAL_MODEL_VIDEO_AUDIO',
  'FAL_MODEL_SOCIAL_IMAGE',
  'FAL_MODEL_SOCIAL_VIDEO',
  'FAL_MODEL_BRAND_CONCEPT',
  'FAL_MODEL_BRAND_MOCKUP',
]) {
  process.env[name] = '';
}
process.env.FAL_API_MODE = 'mock';

const { defaultModel, getCatalogModel, toModelOptionDTO } = await import('./models');

test('default models per generation kind', () => {
  assert.equal(defaultModel('product_image').key, 'seedream-5-pro-edit');
  assert.equal(defaultModel('campaign_image').key, 'gpt-image-2.6-sunburst-edit');
  assert.equal(defaultModel('campaign_video').key, 'minimax-h3-max-ref2v');
  assert.equal(defaultModel('social_image').key, 'nano-banana-2.1-edit');
  assert.equal(defaultModel('social_video').key, 'minimax-h3-max-ref2v');
  // Marka kimliğinde model ürüne göre seçilir (branding-models.ts); bu yalnızca türün genel varsayılanı.
  assert.equal(defaultModel('brand_concept').key, 'nano-banana-2-edit');
  assert.equal(defaultModel('brand_mockup').key, 'nano-banana-2-edit');
  assert.equal(defaultModel('brand_mockup').fallbackWithoutImage, 'nano-banana-2');
});

test('videos default to reference-to-video: references are optional and sound is native', () => {
  const ref2v = defaultModel('social_video');
  assert.equal(ref2v.endpointId, 'minimax/h3-max/reference-to-video');
  assert.equal(ref2v.capabilities.requiresImage, false, 'the wizards start the video right away, without waiting for an image');
  assert.equal(ref2v.capabilities.multiImage, true);
  assert.equal(toModelOptionDTO(ref2v).producesAudio, true);
});

test('H3 Max reference-to-video input follows the fal schema', () => {
  const input = defaultModel('social_video').buildInput({
    prompt: 'p', aspectRatio: '9:16', durationSec: 10,
    referenceImageUrls: Array.from({ length: 11 }, (_, i) => `https://x/${i}.png`),
  });
  // Şema 9'a izin verir ama ilk 4 kare referans ücretsizdir (fal fiyat notu); fazlası görsel başına ~$0.02.
  assert.equal((input.reference_image_urls as string[]).length, 4, 'only the four free reference images');
  assert.equal(input.duration, 10, 'duration is a number');
  assert.equal(input.resolution, '480P');
  assert.equal(input.aspect_ratio, '9:16');
  assert.equal(input.prompt_expansion_mode, 'balanced', 'required by the schema');
  assert.equal(defaultModel('campaign_video').buildInput({ prompt: 'p', aspectRatio: '4:5' }).aspect_ratio, '3:4');
});

test('image defaults fall back to the text-to-image sibling when there is no photo', () => {
  assert.equal(getCatalogModel('seedream-5-pro-edit')?.fallbackWithoutImage, 'seedream-5-pro');
  assert.equal(getCatalogModel('gpt-image-2.6-sunburst-edit')?.fallbackWithoutImage, 'gpt-image-2.6-sunburst');
  assert.equal(getCatalogModel('nano-banana-2.1-edit')?.fallbackWithoutImage, 'nano-banana-2.1');
});

test('social media images use the native ratio and 2K; other images stay at 1K', () => {
  const edit = getCatalogModel('nano-banana-2.1-edit')!;
  const post = edit.buildInput({ prompt: 'p', aspectRatio: '4:5', referenceImageUrls: ['https://x/dish.png'], highDetail: true });
  assert.equal(post.aspect_ratio, '4:5', 'no more 3:4 for Instagram posts');
  assert.equal(post.resolution, '2K');
  assert.equal(edit.buildInput({ prompt: 'p', aspectRatio: '9:16' }).resolution, '1K');
  assert.equal(getCatalogModel('nano-banana-2.1')!.buildInput({ prompt: 'p', aspectRatio: '9:16', highDetail: true }).resolution, '2K');
});

test('the text-only MiniMax model stays silent unless an audio model is configured', () => {
  assert.equal(toModelOptionDTO(getCatalogModel('minimax-h3-max-t2v')!).producesAudio, false, 'no FAL_MODEL_VIDEO_AUDIO → no sound');
  assert.equal(toModelOptionDTO(getCatalogModel('kling-v3-pro-i2v')!).producesAudio, true, 'native audio models still report sound');
});

test('GPT Image uses medium quality only when the image carries text', () => {
  const gpt = getCatalogModel('gpt-image-2.6-sunburst-edit')!;
  const base = { prompt: 'p', aspectRatio: '4:5' as const, imageUrl: 'https://x/a.png' };
  assert.equal(gpt.buildInput(base).quality, 'low');
  assert.equal(gpt.buildInput({ ...base, textInImage: true }).quality, 'medium');
  assert.equal(getCatalogModel('gpt-image-2.6-sunburst')!.buildInput({ ...base, textInImage: true }).quality, 'medium');
});
