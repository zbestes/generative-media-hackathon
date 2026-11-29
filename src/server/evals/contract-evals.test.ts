import assert from 'node:assert/strict';
import { test } from 'node:test';

// env.ts import anında okunur: yerel .env'deki model seçimleri evali etkilemesin (varsayılanlar denetlenir).
for (const name of [
  'FAL_MODEL_PRODUCT_IMAGE', 'FAL_MODEL_CAMPAIGN_IMAGE', 'FAL_MODEL_CAMPAIGN_VIDEO', 'FAL_MODEL_VIDEO_AUDIO',
  'FAL_MODEL_SOCIAL_IMAGE', 'FAL_MODEL_SOCIAL_VIDEO', 'FAL_MODEL_BRAND_CONCEPT', 'FAL_MODEL_BRAND_MOCKUP',
]) process.env[name] = '';
process.env.FAL_API_MODE = 'mock';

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

/**
 * fal'ın hazır boyut adlarının oranı: portrait_4_3 3:4'tür (768x1024), 4:5 değil. 2026-11-28'de 4:5 isteyen kampanya
 * görseli ve Instagram post'u bu yüzden 3:4 üretiyordu (fal Agent incelemesi, OpenAPI image_size enum'u).
 */
const PRESET_RATIO: Record<string, number> = {
  square: 1, square_hd: 1, portrait_4_3: 3 / 4, portrait_16_9: 9 / 16, landscape_4_3: 4 / 3, landscape_16_9: 16 / 9,
};

test('GPT Image draws exactly the aspect ratio the product asks for', () => {
  for (const key of ['gpt-image-2.6-sunburst-edit', 'gpt-image-2.6-sunburst']) {
    const model = getCatalogModel(key)!;
    for (const aspectRatio of ['1:1', '4:5', '3:4', '4:3', '16:9', '9:16'] as const) {
      const size = model.buildInput({ prompt: 'p', aspectRatio, imageUrl: img(0) }).image_size as string | { width: number; height: number };
      const actual = typeof size === 'string' ? PRESET_RATIO[size] : size.width / size.height;
      const [w, h] = aspectRatio.split(':').map(Number);
      assert.ok(Math.abs(actual - w / h) < 0.01, `${key} ${aspectRatio}: image_size ${JSON.stringify(size)}`);
    }
  }
});
