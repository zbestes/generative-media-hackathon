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
  for (const key of ['gpt-image-2-edit', 'gpt-image-2.5-sunburst-edit', 'gpt-image-2.5-flare']) {
    assert.equal(inputOf(key).quality, 'low', key);
  }
});

test('square GPT images use the standard size, not the HD one', () => {
  const model = MODEL_CATALOG.find((item) => item.key === 'gpt-image-2.5-flare');
  assert.equal(model?.buildInput({ ...ctx, aspectRatio: '1:1' }).image_size, 'square');
});

