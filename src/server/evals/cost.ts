import { PIPELINES, type ContentPipeline } from '../pipelines/registry';
import { defaultModel, HIGH_DETAIL_KINDS, type CatalogModel } from '../config/models';
import { CONCEPT_COUNT } from '../services/campaign-creative.service';
import type { GenerationKind } from '../../shared/types';
import type { AspectRatio } from '../../shared/schemas';

/**
 * Ürün (içerik hattı) başına fal maliyet tahmini, canlı çağrı yapmadan, belgelenmiş fiyat formüllerinden
 * (2026-11-28, fal model sayfalarındaki "Pricing" bölümleri). Aralık verilir: alt = belgelenen en düşük, üst = belirsiz
 * kalemlerin kötü durumu.
 *  - Seedream 5.0 Pro: "$0.0675 + $(0.0045 x number of additional input images) per output image" (≤1536x1536; biz
 *    921.600 px'lik alt sınırın hemen üstünde gönderiyoruz). https://fal.ai/models/bytedance/seedream/v5/pro/edit/llms.txt
 *  - GPT Image 2.6: token bazlı; girdi metin $5, girdi görsel $8, metin çıktısı (reasoning dahil) $10, görsel çıktısı $30
 *    / 1M. Görsel çıktısının boyut başına maliyeti fal'ın tablosundan: 1024x768 low $0.01689 / medium $0.02979,
 *    1024x1024 low $0.02469 / medium $0.04347, 1024x1536 low $0.01992 / medium $0.03396. Kare olmayan boyutlarımızın
 *    en büyüğü 960x1200 olduğu için 1024x1536 değeri üst tahmin olarak kullanılır. Referans görsel başına girdi tokenı belgelenmemiş (UNVERIFIED, ~765 varsayımı).
 *    Üst sınır, belge örneğindeki 1.000 metin çıktısı tokenını (reasoning) ekler.
 *    https://fal.ai/models/openai/gpt-image-2.6/sunburst/edit
 *  - MiniMax H3 Max reference-to-video: "$0.05 per second for 480p"; istek başına 4.096 referans tokenı ücretsiz, fazlası
 *    $0.02 / 1k. Görsel tokenı şekle göre: kare 1.024, 3:4 / 4:3 1.376, 9:16 / 16:9 1.824. Ek ücret istek başına bir kez.
 *    https://fal.ai/models/minimax/h3-max/reference-to-video
 *  - MiniMax H3 Max text-to-video: 2026-11-16'dan beri $0.05 / saniye (480p).
 *    https://fal.ai/models/minimax/h3-max/text-to-video/llms.txt
 *  - Kling 3.0 Pro: $0.112 / saniye ses kapalı, $0.168 ses açık. https://fal.ai/models/fal-ai/kling-video/v3/pro/image-to-video/llms.txt
 *  - Nano Banana 2.1: token bazlı; girdi $1.764, metin/thinking çıktısı $8.823, görsel çıktısı $35.294 / 1M. Çıktı görseli
 *    1K ~1.120, 2K ~1.680 token; girdi görseli ~1.120 token. thinking_level varsayılanı medium: üst sınır 1.000 thinking
 *    tokenı ekler (UNVERIFIED sayı). https://fal.ai/models/google/nano-banana-2.1/edit
 *  - Nano Banana 2 (edit ve metinden görsel): "$0.08 per image"; "2K and 4K outputs will be charged at 1.5 times and 2 times
 *    the standard rate". Marka kimliğinde detail: 'high' 2K ister. https://fal.ai/models/fal-ai/nano-banana-2/edit/llms.txt
 *  - Nano Banana Pro edit: "$0.15 per image" (1K/2K), 4K iki katı. https://fal.ai/models/fal-ai/nano-banana-pro/edit/llms.txt
 *  - OpenRouter metin/görsel: token bazlı, sabit tavan yok; ölçülen eleştiri çağrısı $0.00057 (OPENROUTER_CALL_USD).
 */
export interface CostRange {
  low: number;
  high: number;
  note: string;
}

/** Referans görsel şekli; menü fotoğrafları çoğunlukla 4:3 / 3:4 olduğu için varsayılan '3:4'. */
export type ReferenceShape = '1:1' | '3:4' | '9:16';

export interface GenerationCostInput {
  kind: GenerationKind;
  model?: CatalogModel;
  durationSec?: number;
  referenceImages?: number;
  referenceShape?: ReferenceShape;
  aspectRatio?: AspectRatio;
  /** Görsele yazı çizilecek (GPT Image medium kalite) */
  textInImage?: boolean;
  /** Destekleyen modellerde 2K (HIGH_DETAIL_KINDS) */
  highDetail?: boolean;
  withAudio?: boolean;
}

/** H3 Max referans görsel tokenı (fal fiyat tablosu) ve istek başına ücretsiz havuz. */
const H3_REFERENCE_TOKENS: Record<ReferenceShape, number> = { '1:1': 1024, '3:4': 1376, '9:16': 1824 };
const H3_FREE_REFERENCE_TOKENS = 4096;

/** GPT Image 2.6 görsel çıktısı, fal tablosu (USD). */
/** Kare olmayan boyutlarımız (960x1200 en büyüğü) için 1024x1536 değeri üst tahmindir. */
const GPT_OUTPUT_USD = { square: { low: 0.02469, medium: 0.04347 }, portrait: { low: 0.01992, medium: 0.03396 } };
/** UNVERIFIED: referans görsel başına girdi tokenı; belge yalnızca token bazlı olduğunu söylüyor. */
const GPT_REFERENCE_TOKENS = 765;
const GPT_PROMPT_TOKENS = 1500;
/** Belge örneği: "If the request also reports 1,000 text-output tokens". */
const GPT_REASONING_TOKENS_HIGH = 1000;

/** Nano Banana 2.1 tokenları (fal fiyat notu). */
const NANO21_OUTPUT_TOKENS = { '1K': 1120, '2K': 1680 };
const NANO21_INPUT_IMAGE_TOKENS = 1120;
const NANO21_THINKING_TOKENS_HIGH = 1000;

/**
 * OpenRouter çağrısı. Ölçüm (2026-11-28, Gemini 2.5 Flash, 3 görsel, 797 girdi + 131 çıktı tokenı): usage.cost
 * $0.0005666. Üst değer daha uzun yanıtlar için ~5 katı.
 */
const OPENROUTER_CALL_USD = { low: 0.0006, high: 0.003 };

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
      const quality = input.textInImage ? 'medium' : 'low';
      const grid = input.aspectRatio === '1:1' ? 'square' : 'portrait';
      const low = GPT_OUTPUT_USD[grid][quality] + (refs * GPT_REFERENCE_TOKENS * 8 + GPT_PROMPT_TOKENS * 5) / 1_000_000;
      const high = low + (GPT_REASONING_TOKENS_HIGH * 10) / 1_000_000;
      return { low: round(low), high: round(high), note: `GPT Image ${quality} ${grid}, token-based (reference tokens UNVERIFIED)` };
    }
    case 'minimax/h3-max/reference-to-video': {
      const tokens = refs * H3_REFERENCE_TOKENS[input.referenceShape ?? '3:4'];
      const surcharge = (Math.max(0, tokens - H3_FREE_REFERENCE_TOKENS) * 0.02) / 1000;
      const cost = round(0.05 * seconds + surcharge);
      return { low: cost, high: cost, note: `H3 ref2v 480p ${seconds}s, ${refs} ${input.referenceShape ?? '3:4'} refs` };
    }
    case 'minimax/h3-max/text-to-video':
      return { low: round(0.05 * seconds), high: round(0.05 * seconds), note: `H3 t2v 480p ${seconds}s` };
    case 'fal-ai/kling-video/v3/pro/image-to-video':
    case 'fal-ai/kling-video/v3/pro/text-to-video': {
      const rate = input.withAudio === false ? 0.112 : 0.168;
      return { low: round(rate * seconds), high: round(rate * seconds), note: `Kling 3.0 Pro ${seconds}s, audio ${input.withAudio === false ? 'off' : 'on'}` };
    }
    case 'google/nano-banana-2.1/edit':
    case 'google/nano-banana-2.1': {
      const resolution = input.highDetail ? '2K' : '1K';
      const low = (NANO21_OUTPUT_TOKENS[resolution] * 35.294 + (refs * NANO21_INPUT_IMAGE_TOKENS + GPT_PROMPT_TOKENS) * 1.764) / 1_000_000;
      const high = low + (NANO21_THINKING_TOKENS_HIGH * 8.823) / 1_000_000;
      return { low: round(low), high: round(high), note: `Nano Banana 2.1 ${resolution}, token-based (thinking tokens UNVERIFIED)` };
    }
    case 'fal-ai/nano-banana-2/edit':
    case 'fal-ai/nano-banana-2':
      // 1K taban; marka tasarımında detail: 'high' 2K'ya (1.5x) çıkarır.
      return { low: 0.08, high: round(0.08 * 1.5), note: 'Nano Banana 2 1K, 2K for high-detail brand items' };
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
      return estimateGeneration({ kind: 'product_image', referenceImages: 1, aspectRatio: pipeline.aspectRatios[0] });
    case 'campaign_image': {
      // Creative engineer döngüsü (campaign-creative.service): art director + konsept başına görsel ve eleştiri;
      // üst sınırda her görsel bir kez düzeltilir (görsel + eleştiri tekrar).
      const image = estimateGeneration({ kind: 'campaign_image', referenceImages: 2, aspectRatio: pipeline.aspectRatios[0] });
      // Görsel başına iki eleştiri çağrısı (kapılar + kreatif puan).
      const llmCalls = { low: 1 + 2 * CONCEPT_COUNT, high: 1 + 4 * CONCEPT_COUNT };
      return {
        low: round(CONCEPT_COUNT * image.low + llmCalls.low * OPENROUTER_CALL_USD.low),
        high: round(2 * CONCEPT_COUNT * image.high + llmCalls.high * OPENROUTER_CALL_USD.high),
        note: `${CONCEPT_COUNT} concepts, up to ${CONCEPT_COUNT} repairs; ${image.note}`,
      };
    }
    case 'campaign_video':
      return estimateGeneration({ kind: 'campaign_video', referenceImages: 2, durationSec: duration });
    case 'instagram_post':
    case 'instagram_story':
      return estimateGeneration({ kind: 'social_image', referenceImages: 2, textInImage: opts.withHeadline ?? true, aspectRatio: pipeline.aspectRatios[0], highDetail: HIGH_DETAIL_KINDS.includes('social_image') });
    case 'instagram_reels':
    case 'ad_video':
      return add(
        estimateGeneration({ kind: 'social_image', referenceImages: 2, textInImage: opts.withHeadline ?? true, aspectRatio: pipeline.aspectRatios[0], highDetail: HIGH_DETAIL_KINDS.includes('social_image') }),
        estimateGeneration({ kind: 'social_video', referenceImages: 2, durationSec: duration }),
      );
    default:
      // Marka ürünleri: konsept, sonra konseptten mockup.
      return add(estimateGeneration({ kind: 'brand_concept', referenceImages: 1, textInImage: true, aspectRatio: pipeline.aspectRatios[0] }), estimateGeneration({ kind: 'brand_mockup', referenceImages: 1 }));
  }
}

export function costTable(opts: { durationSec?: number } = {}): Array<{ id: string; low: number; high: number; note: string }> {
  return PIPELINES.map((pipeline) => ({ id: pipeline.id, ...estimatePipeline(pipeline, opts) }));
}
