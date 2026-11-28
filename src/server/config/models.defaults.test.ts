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
]) {
  process.env[name] = '';
}
process.env.FAL_KEY = '';

const { defaultModel, getCatalogModel, toModelOptionDTO } = await import('./models');

test('default models per generation kind', () => {
  assert.equal(defaultModel('product_image').key, 'seedream-5-pro-edit');
  assert.equal(defaultModel('campaign_image').key, 'gpt-image-2.6-sunburst-edit');
  assert.equal(defaultModel('campaign_video').key, 'minimax-h3-max-t2v');
  assert.equal(defaultModel('social_image').key, 'gpt-image-2.6-sunburst-edit');
  assert.equal(defaultModel('social_video').key, 'kling-v3-pro-i2v');
});

test('social video animates its cover image and falls back to text-to-video without one', () => {
  const kling = defaultModel('social_video');
  assert.equal(kling.capabilities.requiresImage, true, 'the social wizard waits for the cover image');
  assert.equal(kling.fallbackWithoutImage, 'kling-v3-pro-t2v');
  assert.equal(toModelOptionDTO(kling).producesAudio, true);
});

test('image defaults fall back to the text-to-image sibling when there is no photo', () => {
  assert.equal(getCatalogModel('seedream-5-pro-edit')?.fallbackWithoutImage, 'seedream-5-pro');
  assert.equal(getCatalogModel('gpt-image-2.6-sunburst-edit')?.fallbackWithoutImage, 'gpt-image-2.6-sunburst');
});

test('the default video model is text-only and silent unless an audio model is configured', () => {
  const minimax = toModelOptionDTO(defaultModel('campaign_video'));
  assert.equal(minimax.capabilities.requiresImage, false, 'the campaign wizard must not wait for the image');
  assert.equal(minimax.producesAudio, false, 'no FAL_MODEL_VIDEO_AUDIO → no sound');
  assert.equal(toModelOptionDTO(getCatalogModel('kling-v3-pro-i2v')!).producesAudio, true, 'native audio models still report sound');
});

test('GPT Image uses medium quality only when the image carries text', () => {
  const gpt = getCatalogModel('gpt-image-2.6-sunburst-edit')!;
  const base = { prompt: 'p', aspectRatio: '4:5' as const, imageUrl: 'https://x/a.png' };
  assert.equal(gpt.buildInput(base).quality, 'low');
  assert.equal(gpt.buildInput({ ...base, textInImage: true }).quality, 'medium');
  assert.equal(getCatalogModel('gpt-image-2.6-sunburst')!.buildInput({ ...base, textInImage: true }).quality, 'medium');
});
