import assert from 'node:assert/strict';
import { test } from 'node:test';

// env.ts import anında okunur: yerel .env'deki model seçimleri evali etkilemesin (varsayılanlar denetlenir).
for (const name of [
  'FAL_MODEL_PRODUCT_IMAGE', 'FAL_MODEL_CAMPAIGN_IMAGE', 'FAL_MODEL_CAMPAIGN_VIDEO', 'FAL_MODEL_VIDEO_AUDIO',
  'FAL_MODEL_SOCIAL_IMAGE', 'FAL_MODEL_SOCIAL_VIDEO', 'FAL_MODEL_BRAND_CONCEPT', 'FAL_MODEL_BRAND_MOCKUP',
]) process.env[name] = '';
process.env.FAL_KEY = '';

const { defaultModel, getCatalogModel } = await import('../config/models');
const { PIPELINES } = await import('../pipelines/registry');
const { checkContract, contractFor } = await import('./model-contracts');
type ModelInputContext = import('../config/models').ModelInputContext;
type GenerationKind = import('../../shared/types').GenerationKind;

/**
 * Sözleşme evali: her ürün hattının kullandığı varsayılan ve yedek (görselsiz) modele, hattın tüm oranları, iki
 * süre, 0-6 referans ve yazılı/yazısız durumlar için giden girdi, belgelenmiş şemaya uymalı. Canlı çağrı yok.
 */
const img = (i: number) => `https://example.com/ref-${i}.jpg`;

function modelsFor(kind: GenerationKind) {
  const primary = defaultModel(kind);
  const fallback = getCatalogModel(primary.fallbackWithoutImage);
  return fallback ? [primary, fallback] : [primary];
}

const contexts = (ratios: readonly string[]) =>
  ratios.flatMap((aspectRatio) =>
    [5, 10].flatMap((durationSec) =>
      [0, 1, 4, 6].flatMap((refs) =>
        [false, true].map(
          (textInImage): ModelInputContext => ({
            prompt: 'p'.repeat(1800),
            negativePrompt: 'blurry',
            imageUrl: refs > 0 ? img(0) : undefined,
            referenceImageUrls: Array.from({ length: Math.max(0, refs - 1) }, (_, i) => img(i + 1)),
            aspectRatio: aspectRatio as ModelInputContext['aspectRatio'],
            durationSec,
            withAudio: true,
            textInImage,
          }),
        ),
      ),
    ),
  );

test('every default and fallback model of every product has a documented contract', () => {
  for (const pipeline of PIPELINES) {
    for (const kind of pipeline.kinds) {
      for (const model of modelsFor(kind)) assert.ok(contractFor(model.endpointId), `${pipeline.id}/${kind}: ${model.endpointId}`);
    }
  }
});

test('every product sends inputs that match the model docs for all its ratios, durations and reference counts', () => {
  const failures: string[] = [];
  let checked = 0;
  for (const pipeline of PIPELINES) {
    for (const kind of pipeline.kinds) {
      for (const model of modelsFor(kind)) {
        const contract = contractFor(model.endpointId)!;
        for (const ctx of contexts(pipeline.aspectRatios)) {
          // Görsel isteyen model görselsiz çağrılmaz (worker yedeğe düşer); görselsiz model görsel almaz.
          if (model.capabilities.requiresImage && !ctx.imageUrl) continue;
          const problems = checkContract(contract, model.buildInput(ctx));
          checked += 1;
          for (const problem of problems) failures.push(`${pipeline.id} ${model.key} ${ctx.aspectRatio} ${ctx.durationSec}s refs=${ctx.referenceImageUrls!.length + (ctx.imageUrl ? 1 : 0)}: ${problem}`);
        }
      }
    }
  }
  assert.ok(checked > 500, `checked ${checked} inputs`);
  assert.deepEqual([...new Set(failures)], []);
});
