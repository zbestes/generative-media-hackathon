import { PIPELINES, type ContentPipeline } from '../pipelines/registry';
import { defaultModel, type CatalogModel } from '../config/models';
import type { GenerationKind } from '../../shared/types';

/**
 * Ürün (içerik hattı) başına fal maliyet tahmini, canlı çağrı yapmadan, belgelenmiş fiyat formüllerinden
 * (2026-11-28). Aralık verilir: alt = belgelenen en düşük, üst = belirsiz kalemlerin kötü durumu.
 *  - Seedream 5.0 Pro: "$0.0675 + $(0.0045 x number of additional input images) per output image" (≤1536x1536).
 *    https://fal.ai/models/bytedance/seedream/v5/pro/edit/llms.txt
 *  - GPT Image 2.6: token bazlı; çıktı görsel tokenı $30 / 1M, girdi görsel $8 / 1M, metin $5 / 1M
 *    (https://fal.ai/models/openai/gpt-image-2.6/sunburst/edit/llms.txt). Kare başına token sayısı 2.6 için
 *    belgelenmemiş (UNVERIFIED); alt sınır low kalitede ~272, medium ~1056 çıktı tokenı varsayımıyla, üst sınır
 *    fal'ın geçmiş ortalaması ($0.078 / çağrı, çoğu high kalite; POST /v1/models/pricing/estimate).
 *  - MiniMax H3 Max reference-to-video: "$0.05 per second for 480p"; ilk dört kare referans görsel ücretsiz, sonraki
 *    her biri ~$0.02. https://fal.ai/models/minimax/h3-max/reference-to-video/llms.txt
 *  - MiniMax H3 Max text-to-video: $0.0375 / saniye (GET /v1/models/pricing).
 *  - Kling 3.0 Pro: $0.14 / saniye (GET /v1/models/pricing).
 *  - Nano Banana Pro edit: "$0.15 per image" (1K/2K), 4K iki katı. https://fal.ai/models/fal-ai/nano-banana-pro/edit/llms.txt
 *  - OpenRouter metin/görsel: token bazlı; kısa istemde ~$0.0006 (belge örneği "cost":0.0005795), üst sınır geçmiş
 *    ortalama $0.015.
 */
export interface CostRange {
  low: number;
  high: number;
  note: string;
}

export interface GenerationCostInput {
  kind: GenerationKind;
  model?: CatalogModel;
  durationSec?: number;
  referenceImages?: number;
  /** Görsele yazı çizilecek (GPT Image medium kalite) */
  textInImage?: boolean;
}

const round = (value: number) => Number(value.toFixed(4));

export function estimateGeneration(input: GenerationCostInput): CostRange {
  const model = input.model ?? defaultModel(input.kind);
  const refs = input.referenceImages ?? 0;
  const seconds = input.durationSec ?? 5;
  switch (model.endpointId) {
    case 'bytedance/seedream/v5/pro/edit':
    case 'bytedance/seedream/v5/pro/text-to-image': {
      const extra = Math.max(0, refs - 1) * 0.0045;
      return { low: round(0.0675 + extra), high: round(0.0675 + extra), note: 'Seedream ≤1536², $0.0045 per extra input' };
    }
    case 'openai/gpt-image-2.6/sunburst/edit':
    case 'openai/gpt-image-2.6/sunburst/text-to-image': {
      const outputTokens = input.textInImage ? 1056 : 272;
      // Girdi: istem ~1500 metin tokenı, referans başına ~765 görsel tokenı (UNVERIFIED varsayım).
      const low = (outputTokens * 30 + refs * 765 * 8 + 1500 * 5) / 1_000_000;
      return { low: round(low), high: 0.078, note: `GPT Image ${input.textInImage ? 'medium' : 'low'}, token-based (2.6 token counts UNVERIFIED)` };
    }
    case 'minimax/h3-max/reference-to-video': {
      const extraRefs = Math.max(0, refs - 4) * 0.02048;
      return { low: round(0.05 * seconds + extraRefs), high: round(0.05 * seconds + extraRefs), note: `H3 ref2v 480p ${seconds}s, ${refs} refs` };
    }
    case 'minimax/h3-max/text-to-video':
      return { low: round(0.0375 * seconds), high: round(0.0375 * seconds), note: `H3 t2v ${seconds}s` };
    case 'fal-ai/kling-video/v3/pro/image-to-video':
    case 'fal-ai/kling-video/v3/pro/text-to-video':
      return { low: round(0.14 * seconds), high: round(0.14 * seconds), note: `Kling 3.0 Pro ${seconds}s` };
    case 'fal-ai/nano-banana-pro/edit':
    case 'fal-ai/nano-banana-pro':
      return { low: 0.15, high: 0.15, note: 'Nano Banana Pro 1K' };
    default:
      return { low: Number.NaN, high: Number.NaN, note: `no documented price recorded for ${model.endpointId}` };
  }
}

const add = (a: CostRange, b: CostRange): CostRange => ({ low: round(a.low + b.low), high: round(a.high + b.high), note: `${a.note}; ${b.note}` });

/** Bir ürün hattının tek çalıştırmasının tahmini (varsayılan modeller, tipik referans sayısı). */
export function estimatePipeline(pipeline: ContentPipeline, opts: { durationSec?: number; withHeadline?: boolean } = {}): CostRange {
  const duration = opts.durationSec ?? 5;
  switch (pipeline.id) {
    case 'menu_photo':
      return estimateGeneration({ kind: 'product_image', referenceImages: 1 });
    case 'campaign_image':
      return estimateGeneration({ kind: 'campaign_image', referenceImages: 2 });
    case 'campaign_video':
      return estimateGeneration({ kind: 'campaign_video', referenceImages: 2, durationSec: duration });
    case 'instagram_post':
    case 'instagram_story':
      return estimateGeneration({ kind: 'social_image', referenceImages: 2, textInImage: opts.withHeadline ?? true });
    case 'instagram_reels':
    case 'ad_video':
      return add(
        estimateGeneration({ kind: 'social_image', referenceImages: 2, textInImage: opts.withHeadline ?? true }),
        estimateGeneration({ kind: 'social_video', referenceImages: 2, durationSec: duration }),
      );
    default:
      // Marka ürünleri: konsept, sonra konseptten mockup.
      return add(estimateGeneration({ kind: 'brand_concept', referenceImages: 1, textInImage: true }), estimateGeneration({ kind: 'brand_mockup', referenceImages: 1 }));
  }
}

export function costTable(opts: { durationSec?: number } = {}): Array<{ id: string; low: number; high: number; note: string }> {
  return PIPELINES.map((pipeline) => ({ id: pipeline.id, ...estimatePipeline(pipeline, opts) }));
}
