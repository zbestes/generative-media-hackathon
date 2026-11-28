import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MODEL_CATALOG, type ModelInputContext } from './models';

const ctx: ModelInputContext = { prompt: 'p', aspectRatio: '9:16', imageUrl: 'https://x/a.png', videoUrl: 'https://x/v.mp4' };
const inputOf = (key: string) => {
  const model = MODEL_CATALOG.find((item) => item.key === key);
  assert.ok(model, `model ${key} is in the catalog`);
  return model.buildInput(ctx);
};

test('video models with a resolution option default to the lowest one', () => {
  assert.equal(inputOf('seedance-2.5-t2v').resolution, '480p');
  assert.equal(inputOf('wan-3.0-prime-ref2v').resolution, '480p');
  // MiniMax expects upper-case values.
  assert.equal(inputOf('minimax-h3-max-t2v').resolution, '480P');
  assert.equal(inputOf('minimax-h3-max-turbo-t2v').resolution, '480P');
});

test('models without a resolution field are not sent one', () => {
  for (const key of ['kling-v3-pro-i2v', 'kling-v3-pro-t2v', 'ltx-2.3-audio2v', 'kling-o3-pro-v2v-edit', 'kling-v3-pro-motion']) {
    assert.equal('resolution' in inputOf(key), false, key);
  }
});

test('no video model requests more than 480p by default', () => {
  for (const model of MODEL_CATALOG.filter((item) => item.output === 'video')) {
    const resolution = model.buildInput(ctx).resolution;
    if (resolution !== undefined) assert.equal(String(resolution).toLowerCase(), '480p', model.key);
  }
});

test('image models default to their lowest resolution or quality', () => {
  for (const key of ['nano-banana-pro-edit', 'nano-banana-pro', 'nano-banana-2.1-edit', 'nano-banana-2.1']) {
    assert.equal(inputOf(key).resolution, '1K', key);
  }
  for (const key of ['gpt-image-2-edit', 'gpt-image-2.5-sunburst-edit', 'gpt-image-2.5-flare', 'gpt-image-2.6-sunburst-edit', 'gpt-image-2.6-sunburst']) {
    assert.equal(inputOf(key).quality, 'low', key);
  }
});

test('Seedream 5.0 Pro sizes stay inside its pixel limits for every aspect ratio', () => {
  for (const key of ['seedream-5-pro-edit', 'seedream-5-pro']) {
    const model = MODEL_CATALOG.find((item) => item.key === key)!;
    for (const aspectRatio of ['1:1', '4:5', '3:4', '16:9', '9:16'] as const) {
      const size = model.buildInput({ ...ctx, aspectRatio }).image_size as { width: number; height: number };
      const pixels = size.width * size.height;
      // fal şeması: toplam piksel 921.600 ile 4.624.220 arasında olmalı.
      assert.ok(pixels >= 921_600 && pixels <= 4_624_220, `${key} ${aspectRatio}: ${size.width}x${size.height}`);
      const [w, h] = aspectRatio.split(':').map(Number);
      assert.ok(Math.abs(size.width / size.height - w / h) < 0.01, `${key} ${aspectRatio} keeps the ratio`);
    }
  }
});

test('every fallbackWithoutImage points to a model that works without an image', () => {
  for (const model of MODEL_CATALOG.filter((item) => item.fallbackWithoutImage)) {
    const fallback = MODEL_CATALOG.find((item) => item.key === model.fallbackWithoutImage);
    assert.ok(fallback, `${model.key} → ${model.fallbackWithoutImage} is in the catalog`);
    assert.equal(fallback.capabilities.requiresImage, false, `${fallback.key} must not require an image`);
    for (const kind of model.kinds) assert.ok(fallback.kinds.includes(kind), `${fallback.key} supports ${kind}`);
  }
});

test('square GPT images use the standard size, not the HD one', () => {
  const model = MODEL_CATALOG.find((item) => item.key === 'gpt-image-2.5-flare');
  assert.equal(model?.buildInput({ ...ctx, aspectRatio: '1:1' }).image_size, 'square');
});


test('detail "high" asks image models for their mid tier (small text in brand designs)', () => {
  const high = (key: string, aspectRatio: '1:1' | '4:5' = '1:1') =>
    MODEL_CATALOG.find((item) => item.key === key)!.buildInput({ ...ctx, aspectRatio, detail: 'high' });
  assert.equal(high('nano-banana-pro-edit').resolution, '2K');
  assert.equal(high('gpt-image-2.6-sunburst-edit').quality, 'medium');
  assert.equal(high('gpt-image-2.6-sunburst-edit').image_size, 'square_hd');
  // Kare dışında temel boyut tablosu kullanılır (4:5 = tam 960x1200).
  assert.deepEqual(high('gpt-image-2.6-sunburst-edit', '4:5').image_size, { width: 960, height: 1200 });
  const size = high('seedream-5-pro-edit', '4:5').image_size as { width: number; height: number };
  assert.ok(size.width * size.height <= 4_624_220 && size.width * size.height > 3_000_000);
});
