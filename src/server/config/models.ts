import type { AspectRatio } from '../../shared/schemas';
import type { GenerationKind, ModelCapabilities, ModelOptionDTO } from '../../shared/types';
import { HttpError } from '../lib/http-error';
import { env } from './env';

/**
 * fal.ai model kataloğu — gelişmiş modda kullanıcının seçebileceği modeller YALNIZCA bunlardır.
 *
 * Kaynak: https://fal.ai/docs/documentation/model-apis/models (2026-11-28 itibarıyla).
 * Input şemaları her modelin https://fal.ai/models/<endpointId>/api sayfasından alındı.
 * "DOĞRULANMADI" notlu alanlar o sayfada görünmüyordu; ilk canlı denemede kontrol edin.
 *
 * Yeni model eklemek için MODEL_CATALOG'a bir kayıt ekleyin:
 *   - endpointId:   fal endpoint id'si (her zaman "fal-ai/" ile başlamaz: "google/...", "openai/...")
 *   - kinds:        hangi üretim türlerinde seçilebilir
 *   - capabilities: arayüzde hangi parametre alanlarının gösterileceği + zorunlu girdiler
 *   - buildInput:   uygulamanın alanlarını modelin input şemasına eşler
 */

export interface ModelInputContext {
  prompt: string;
  negativePrompt?: string;
  /** image-to-image / image-to-video için kaynak görsel (fal storage veya public URL) */
  imageUrl?: string;
  /** Panelden sürüklenen ek referans görseller */
  referenceImageUrls?: string[];
  /** Referans video (panelden sürüklenen) */
  videoUrl?: string;
  /** Referans ses (panelden sürüklenen) */
  audioUrl?: string;
  aspectRatio: AspectRatio;
  seed?: number;
  guidanceScale?: number;
  strength?: number;
  durationSec?: number;
  withAudio?: boolean;
  audioPrompt?: string;
  /** Görsele yazı çizilecek (bkz. advancedRequestSchema.textInImage) */
  textInImage?: boolean;
  /** Sosyal medya görselleri (HIGH_DETAIL_KINDS): destekleyen modellerde daha yüksek çözünürlük */
  highDetail?: boolean;
  /** Video düzenleme (services/video-edit.service): yeniden üretilen parçanın başlangıç ve bitiş kareleri */
  startFrameUrl?: string;
  endFrameUrl?: string;
  /** Görsel kalite katmanı: 'high' = orta kalite / 2K (küçük yazılı marka tasarımları). Boşsa en düşük. */
  detail?: 'standard' | 'high';
}

export interface CatalogModel {
  /** Uygulama içi anahtar (API ve DB'de bu tutulur) */
  key: string;
  endpointId: string;
  label: string;
  description: string;
  kinds: GenerationKind[];
  output: 'image' | 'video';
  capabilities: ModelCapabilities;
  /**
   * Model görsel gerektiriyor ama kaynak/referans yoksa, normal modda (veya model açıkça
   * seçilmemişse) bu modele düşülür. Ör. fotoğrafı olmayan ürün → metinden görsel modeli.
   */
  fallbackWithoutImage?: string;
  /** fal şemasındaki prompt karakter sınırı (yalnızca şemanın bildirdiği modellerde) */
  maxPromptLength?: number;
  /**
   * Modele gönderilen en fazla görsel. Kuyruğa alırken referanslar buna kesilir: prompt'taki "Image N" numaraları
   * modele gerçekten giden görsellerle eşleşsin (yoksa prompt modelin görmediği bir görseli anar).
   */
  maxImages?: number;
  buildInput: (ctx: ModelInputContext) => Record<string, unknown>;
}

// ---------------------------------------------------------------------------
// Yardımcılar
// ---------------------------------------------------------------------------

function compact(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );
}

const allImages = (ctx: ModelInputContext) =>
  [ctx.imageUrl, ...(ctx.referenceImageUrls ?? [])].filter((url): url is string => Boolean(url));

const firstImage = (ctx: ModelInputContext) => allImages(ctx)[0];

/** Kaynak + referanslar; model sınırını aşmaz */
const imageList = (ctx: ModelInputContext, max: number) => {
  const images = allImages(ctx).slice(0, max);
  return images.length ? images : undefined;
};

/**
 * OpenAI GPT Image "image_size": hazır ad ya da {width, height}. Hazır adlarda 4:5 yok (portrait_4_3 = 3:4), bu yüzden
 * 4:5 açık boyutla istenir. Belge (openai/gpt-image-2.6/sunburst): kenarlar 16'nın katı, alan 655.360-8.294.400 px.
 * 960x1200 tam 4:5'tir ve uzun kenarı feast'in önerdiği ~1200 px'tir ("About 1200 px on the long side ... is plenty for
 * a QR menu", feast API belgesi): feast'e giden kampanya görseli büyütülmeden kullanılır. Low kalitede fal tablosuna
 * göre 1024x768'den (~$0.017) en fazla 1024x1536 kadar (~$0.020) tutar.
 */
const GPT_IMAGE_SIZE: Record<AspectRatio, string | { width: number; height: number }> = {
  // 'square_hd' yerine 'square': varsayılan en düşük çözünürlük.
  '1:1': 'square',
  '4:5': { width: 960, height: 1200 },
  '3:4': 'portrait_4_3',
  // feast kampanya görseli tam 1200x896 (feast'in istediği ölçü; 16'nın katı, oran ~4:3).
  '4:3': { width: 1200, height: 896 },
  '16:9': 'landscape_16_9',
  '9:16': 'portrait_16_9',
};

/**
 * Seedream 5.0 Pro "image_size": toplam piksel 921.600 ile 4.624.220 arasında olmalı (fal şeması).
 * Standart boyutların çoğu (square 512², portrait_4_3 768×1024…) bu alt sınırın altında kalır; bu yüzden
 * her oran için sınırı geçen en küçük boyut verilir (varsayılan en düşük çözünürlük kuralıyla uyumlu).
 */
const SEEDREAM_MIN_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  '1:1': { width: 960, height: 960 },
  '4:5': { width: 864, height: 1080 },
  '3:4': { width: 840, height: 1120 },
  '4:3': { width: 1120, height: 840 },
  '16:9': { width: 1280, height: 720 },
  '9:16': { width: 720, height: 1280 },
};

/** detail: 'high' için ~4 MP; şemanın 4.624.220 piksel üst sınırının altında. */
const SEEDREAM_HIGH_SIZE: Record<AspectRatio, { width: number; height: number }> = {
  '1:1': { width: 2048, height: 2048 },
  '4:5': { width: 1792, height: 2240 },
  '3:4': { width: 1728, height: 2304 },
  '4:3': { width: 2304, height: 1728 },
  '16:9': { width: 2560, height: 1440 },
  '9:16': { width: 1440, height: 2560 },
};

/** xAI Grok Imagine aspect_ratio enum'undan bizim oranlarımızla ilgili olanlar (4:5 → 3:4). */
const GROK_RATIOS = ['1:1', '3:4', '4:3', '16:9', '9:16', '2:3', '3:2'] as const;

/** Modelin desteklediği oranlar arasında istenen oranı veya en yakınını seçer. */
function pickRatio(ratio: AspectRatio, supported: readonly string[], fallback: string): string {
  if (supported.includes(ratio)) return ratio;
  if (ratio === '4:5' && supported.includes('3:4')) return '3:4';
  return fallback;
}

const caps = (overrides: Partial<ModelCapabilities>): ModelCapabilities => ({
  negativePrompt: false,
  seed: false,
  guidance: false,
  strength: false,
  aspectRatio: false,
  requiresImage: false,
  requiresVideo: false,
  requiresAudio: false,
  multiImage: false,
  nativeAudio: false,
  ...overrides,
});

const IMAGE_KINDS: GenerationKind[] = ['product_image', 'campaign_image', 'social_image', 'brand_concept', 'brand_mockup'];
const VIDEO_KINDS: GenerationKind[] = ['campaign_video', 'social_video'];

/**
 * Görseller de varsayılan olarak modelin en düşük ayarında üretilir (daha hızlı ve ucuz).
 * Nano Banana ailesi: resolution 1K / 2K / 4K. GPT Image ailesi: quality low / medium / high (ve üstü).
 * Değerler fal şemalarından (fal.ai/api/openapi/queue/openapi.json?endpoint_id=...).
 */
const IMAGE_LOWEST_RESOLUTION = '1K';
/**
 * GPT Image kalitesi: en düşük 'low'; görsele yazı çizilecekse 'medium', çünkü 'low' Türkçe başlığı okunmaz
 * bırakabilir (https://developers.openai.com/api/docs/guides/image-prompting: quality "Controls how much visual
 * detail the model can render, such as texture or small lettering").
 */
/**
 * GPT Image planlama düzeyi (OpenAI `complexity`): varsayılan 'high'. Belge: "Higher levels can help with dense text
 * and complex layouts but add latency" (fal şeması, openai/gpt-image-2.6/sunburst). Yazısız görselde 'low'.
 */
const gptReasoning = (ctx: ModelInputContext) => (ctx.textInImage ? 'high' : 'low');

/**
 * Sosyal medya görselleri (Instagram post, story, kapak) feed'de tam ekran görüldüğü için 2K üretilir.
 * fal fiyatı token başınadır: Nano Banana 2.1 Edit'te görsel başına ~$0.044 (1K) → ~$0.063 (2K).
 */
const IMAGE_HIGH_DETAIL_RESOLUTION = '2K';
export const HIGH_DETAIL_KINDS: readonly GenerationKind[] = ['social_image'];

/**
 * Bir üst katman: sosyal medya görselleri (highDetail) ve marka kimliğinde küçük yazılı tasarımlar
 * (detail: 'high' — kartvizit, menü, tabela, logo).
 */
const nanoResolution = (ctx: ModelInputContext) =>
  ctx.highDetail || ctx.detail === 'high' ? IMAGE_HIGH_DETAIL_RESOLUTION : IMAGE_LOWEST_RESOLUTION;
/** Görsele yazı çizilecekse veya yüksek detay isteniyorsa 'medium' (yukarıdaki açıklama); aksi halde en düşük. */
const gptQuality = (ctx: ModelInputContext) => (ctx.textInImage || ctx.detail === 'high' ? 'medium' : 'low');
const gptSize = (ctx: ModelInputContext) =>
  ctx.detail === 'high' && ctx.aspectRatio === '1:1' ? 'square_hd' : GPT_IMAGE_SIZE[ctx.aspectRatio];
const seedreamSize = (ctx: ModelInputContext) =>
  (ctx.detail === 'high' ? SEEDREAM_HIGH_SIZE : SEEDREAM_MIN_SIZE)[ctx.aspectRatio];

// ---------------------------------------------------------------------------
// Görsel modelleri
// ---------------------------------------------------------------------------

const IMAGE_MODELS: CatalogModel[] = [
  {
    key: 'seedream-5-pro-edit',
    endpointId: 'bytedance/seedream/v5/pro/edit',
    label: 'Seedream 5.0 Pro Edit',
    description: 'ByteDance Seedream 5.0 ile ürün fotoğrafını koruyarak düzenler; 10 referans görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'seedream-5-pro',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 10),
        image_size: seedreamSize(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'seedream-5-pro',
    endpointId: 'bytedance/seedream/v5/pro/text-to-image',
    label: 'Seedream 5.0 Pro',
    description: 'ByteDance Seedream 5.0 ile metinden görsel; kaynak fotoğraf gerekmez.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_size: seedreamSize(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'nano-banana-pro-edit',
    endpointId: 'fal-ai/nano-banana-pro/edit',
    label: 'Nano Banana Pro Edit',
    description: 'Ürün fotoğrafını ve referansları (logo, sahne) koruyarak düzenler; 14 görsele kadar birleştirir.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'nano-banana-pro',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 14),
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'nano-banana-pro',
    endpointId: 'fal-ai/nano-banana-pro',
    label: 'Nano Banana Pro',
    description: 'Metinden yüksek kaliteli görsel üretir; kaynak fotoğraf gerekmez.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'nano-banana-2.1-edit',
    endpointId: 'google/nano-banana-2.1/edit',
    label: 'Nano Banana 2.1 Edit',
    description: 'Gerçek yemeği ve referansları koruyarak düzenler; 4:5 ve 9:16 dahil geniş oran desteği. Pazarlama görsellerinde 2K üretir.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'nano-banana-2.1',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 14),
        video_url: ctx.videoUrl,
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'nano-banana-2.1',
    endpointId: 'google/nano-banana-2.1',
    label: 'Nano Banana 2.1',
    description: 'Metinden görsel üretir; geniş en-boy oranı desteği.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2-edit',
    endpointId: 'openai/gpt-image-2/edit',
    label: 'GPT Image 2 Edit',
    description: 'OpenAI ile görsel düzenleme; 16 referans görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    // Referans yoksa aynı modelin metinden görsel ucu (marka testinde logo birincisi).
    fallbackWithoutImage: 'gpt-image-2',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 16),
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        reasoning_effort: gptReasoning(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2.5-sunburst-edit',
    endpointId: 'openai/gpt-image-2.5/sunburst/edit',
    label: 'GPT Image 2.5 Sunburst Edit',
    description: 'GPT Image 2.5 ile gelişmiş düzenleme; 16 referans görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'gpt-image-2.5-flare',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 16),
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        reasoning_effort: gptReasoning(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2.6-sunburst-edit',
    endpointId: 'openai/gpt-image-2.6/sunburst/edit',
    label: 'GPT Image 2.6 Sunburst Edit',
    description: 'GPT Image 2.6 ile kampanya görseli; seçilen yemeklerin fotoğraflarını birleştirir (16 referansa kadar).',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    // Fotoğraflı yemek seçilmediyse aynı ailenin metinden görsel ucuna düşülür.
    fallbackWithoutImage: 'gpt-image-2.6-sunburst',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 16),
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        reasoning_effort: gptReasoning(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2.6-sunburst',
    endpointId: 'openai/gpt-image-2.6/sunburst/text-to-image',
    label: 'GPT Image 2.6 Sunburst',
    description: 'GPT Image 2.6 ile metinden görsel; afiş ve kampanya yazılarında güçlü.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        reasoning_effort: gptReasoning(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2.5-flare',
    endpointId: 'openai/gpt-image-2.5/flare/text-to-image',
    label: 'GPT Image 2.5 Flare',
    description: 'GPT Image 2.5 ile metinden görsel; metin/afiş yazılarında güçlü.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        reasoning_effort: gptReasoning(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'gpt-image-2',
    endpointId: 'openai/gpt-image-2',
    label: 'GPT Image 2',
    description: 'OpenAI GPT Image 2 ile metinden görsel; logo ve yazılı tasarımlarda güçlü.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    maxPromptLength: 32000,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_size: gptSize(ctx),
        quality: gptQuality(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  // --- Marka kimliği testinde (2026-11) karşılaştırılan modeller: Nano Banana 2, Krea 3, Kling O3, Grok Imagine.
  // Şemalar fal OpenAPI'sinden (fal.ai/api/openapi/queue/openapi.json?endpoint_id=...).
  {
    key: 'nano-banana-2-edit',
    endpointId: 'fal-ai/nano-banana-2/edit',
    label: 'Nano Banana 2 Edit',
    description: 'Google Nano Banana 2 ile düzenleme; yazılı tasarımlarda (menü, kartvizit) en iyisi. 14 görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'nano-banana-2',
    maxPromptLength: 50000,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 14),
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'nano-banana-2',
    endpointId: 'fal-ai/nano-banana-2',
    label: 'Nano Banana 2',
    description: 'Google Nano Banana 2 ile metinden görsel.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true }),
    maxPromptLength: 50000,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        aspect_ratio: ctx.aspectRatio,
        resolution: nanoResolution(ctx),
        seed: ctx.seed,
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'krea-3-edit',
    endpointId: 'krea/v3/edit',
    label: 'Krea 3 Edit',
    description: 'Krea 3 ile düzenleme; ambalaj ve etiketlerde başarılı. 8 görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'krea-3',
    maxPromptLength: 5000,
    maxImages: 8,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 8),
        image_size: gptSize(ctx),
        seed: ctx.seed,
        output_format: 'png',
      }),
  },
  {
    key: 'krea-3',
    endpointId: 'krea/v3/text-to-image',
    label: 'Krea 3',
    description: 'Krea 3 ile metinden görsel.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ seed: true, aspectRatio: true }),
    maxPromptLength: 5000,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_size: gptSize(ctx),
        seed: ctx.seed,
        output_format: 'png',
      }),
  },
  {
    key: 'kling-o3-image-edit',
    endpointId: 'fal-ai/kling-image/o3/image-to-image',
    label: 'Kling O3 Image Edit',
    description: 'Kling O3 ile düzenleme; giyilen kıyafet, sticker ve etiketlerde güçlü. 10 görsele kadar.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'kling-o3-image',
    maxPromptLength: 2500,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 10),
        aspect_ratio: pickRatio(ctx.aspectRatio, ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'], 'auto'),
        resolution: nanoResolution(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'kling-o3-image',
    endpointId: 'fal-ai/kling-image/o3/text-to-image',
    label: 'Kling O3 Image',
    description: 'Kling O3 ile metinden görsel.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    maxPromptLength: 2500,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        aspect_ratio: pickRatio(ctx.aspectRatio, ['16:9', '9:16', '1:1', '4:3', '3:4', '3:2', '2:3', '21:9'], '1:1'),
        resolution: nanoResolution(ctx),
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'grok-imagine-edit',
    endpointId: 'xai/grok-imagine-image/edit',
    label: 'Grok Imagine Edit',
    description: 'xAI Grok Imagine ile düzenleme; en gerçekçi sahneler (peçete, poşet). En fazla 3 görsel.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true, requiresImage: true, multiImage: true }),
    fallbackWithoutImage: 'grok-imagine',
    maxPromptLength: 8000,
    maxImages: 3,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_urls: imageList(ctx, 3),
        aspect_ratio: pickRatio(ctx.aspectRatio, GROK_RATIOS, 'auto'),
        resolution: ctx.detail === 'high' ? '2k' : '1k',
        num_images: 1,
        output_format: 'png',
      }),
  },
  {
    key: 'grok-imagine',
    endpointId: 'xai/grok-imagine-image',
    label: 'Grok Imagine',
    description: 'xAI Grok Imagine ile metinden görsel.',
    kinds: IMAGE_KINDS,
    output: 'image',
    capabilities: caps({ aspectRatio: true }),
    maxPromptLength: 8000,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        aspect_ratio: pickRatio(ctx.aspectRatio, GROK_RATIOS, '1:1'),
        resolution: ctx.detail === 'high' ? '2k' : '1k',
        num_images: 1,
        output_format: 'png',
      }),
  },
];

// ---------------------------------------------------------------------------
// Video modelleri (listedeki tüm üretim modelleri; elemek için kaydı silin)
// ---------------------------------------------------------------------------

/**
 * Kampanya videoları varsayılan olarak modelin en düşük çözünürlüğünde üretilir (daha hızlı ve ucuz).
 * Seedance 2.5, Wan 3.0 ve MiniMax H3 için fal şemasındaki en düşük değer 480p'dir.
 * Kling ve LTX uçlarında çözünürlük alanı yoktur: Kling'de çözünürlük uç katmanına (pro / standard) bağlıdır.
 */
const LOWEST_RESOLUTION = '480p';

/**
 * H3 Max reference-to-video'ya gönderilen en fazla referans görsel. İstek başına 4.096 referans tokenı ücretsizdir:
 * kare görsel 1.024, 3:4 / 4:3 görsel 1.376 token sayılır (fal fiyat tablosu). Kare 4 görsel ücretsizdir; kare olmayan
 * menü fotoğraflarında 4 görsel yaklaşık $0.028 ek ücret getirir (evals/cost.ts hesaplar).
 */
export const H3_FREE_REFERENCE_IMAGES = 4;

const KLING_RATIOS = ['16:9', '9:16', '1:1'] as const;
const WIDE_RATIOS = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const;

const minimaxT2V = (key: string, endpointId: string, label: string, description: string): CatalogModel => ({
  key,
  endpointId,
  label,
  description,
  kinds: VIDEO_KINDS,
  output: 'video',
  capabilities: caps({ seed: true, aspectRatio: true }),
  buildInput: (ctx) =>
    compact({
      prompt: ctx.prompt,
      duration: ctx.durationSec ?? 5,
      aspect_ratio: pickRatio(ctx.aspectRatio, WIDE_RATIOS, '16:9'),
      seed: ctx.seed,
      // MiniMax çözünürlük değerlerini büyük harfle bekler: 480P / 768P / 1080P.
      resolution: LOWEST_RESOLUTION.toUpperCase(),
      prompt_expansion_mode: 'balanced',
      // Panelden ses bırakıldıysa hedef ses olarak kullanılır.
      target_audio_url: ctx.audioUrl,
    }),
});

const VIDEO_MODELS: CatalogModel[] = [
  {
    key: 'kling-v3-pro-i2v',
    endpointId: 'fal-ai/kling-video/v3/pro/image-to-video',
    label: 'Kling 3.0 Pro Image-to-Video',
    description: 'Kampanya görselini sesli videoya dönüştürür (3–15 sn).',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ negativePrompt: true, guidance: true, requiresImage: true, nativeAudio: true }),
    fallbackWithoutImage: 'kling-v3-pro-t2v',
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        start_image_url: firstImage(ctx),
        duration: String(ctx.durationSec ?? 5),
        generate_audio: ctx.withAudio ?? false,
        negative_prompt: ctx.negativePrompt,
        cfg_scale: ctx.guidanceScale !== undefined ? Math.min(1, ctx.guidanceScale / 20) : undefined,
      }),
  },
  {
    key: 'kling-v3-pro-t2v',
    endpointId: 'fal-ai/kling-video/v3/pro/text-to-video',
    label: 'Kling 3.0 Pro Text-to-Video',
    description: 'Metinden sesli video üretir.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ negativePrompt: true, guidance: true, aspectRatio: true, nativeAudio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        duration: String(ctx.durationSec ?? 5),
        aspect_ratio: pickRatio(ctx.aspectRatio, KLING_RATIOS, '9:16'),
        generate_audio: ctx.withAudio ?? false,
        negative_prompt: ctx.negativePrompt,
        cfg_scale: ctx.guidanceScale !== undefined ? Math.min(1, ctx.guidanceScale / 20) : undefined,
      }),
  },
  {
    key: 'seedance-2.5-t2v',
    endpointId: 'bytedance/seedance-2.5/text-to-video',
    label: 'Seedance 2.5 Text-to-Video',
    description: 'Metinden sesli video (efekt, ortam sesi, konuşma); 4K’ya kadar.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ aspectRatio: true, nativeAudio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        // DOĞRULANMADI: enum değerlerinin string mi sayı mı olduğu ("auto", 4…30)
        duration: String(ctx.durationSec ?? 5),
        aspect_ratio: pickRatio(ctx.aspectRatio, WIDE_RATIOS, '9:16'),
        resolution: LOWEST_RESOLUTION,
        generate_audio: ctx.withAudio ?? false,
      }),
  },
  {
    key: 'wan-3.0-prime-ref2v',
    endpointId: 'alibaba/wan-3.0-prime/reference-to-video',
    label: 'Wan 3.0 Prime Reference-to-Video',
    description: 'Görsel, video ve ses referanslarından sesli video; panelden çoklu referans alır.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ seed: true, aspectRatio: true, multiImage: true, nativeAudio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        reference_image_urls: imageList(ctx, 10),
        reference_video_urls: ctx.videoUrl ? [ctx.videoUrl] : undefined,
        reference_audio_urls: ctx.audioUrl ? [ctx.audioUrl] : undefined,
        duration: ctx.durationSec ?? 5,
        aspect_ratio: pickRatio(ctx.aspectRatio, WIDE_RATIOS, 'adaptive'),
        resolution: LOWEST_RESOLUTION,
        audio: ctx.withAudio ?? false,
        seed: ctx.seed,
      }),
  },
  {
    key: 'minimax-h3-max-ref2v',
    endpointId: 'minimax/h3-max/reference-to-video',
    label: 'MiniMax H3 Max Reference-to-Video',
    description: 'Gerçek yemek, mekân ve kişi fotoğraflarını (9 görsele kadar) aynı sahnede birleştirip aksiyonlu video üretir; sesini kendisi üretir.',
    kinds: VIDEO_KINDS,
    output: 'video',
    // fal şeması (minimax/h3-max/reference-to-video): referanslar isteğe bağlı (en fazla 9 görsel, toplam 12 dosya),
    // duration sayı (0.92–15), resolution "480P" | "768P" | "1080P", negatif prompt ve ses açma/kapama alanı yok.
    capabilities: caps({ seed: true, aspectRatio: true, multiImage: true, nativeAudio: true }),
    maxImages: H3_FREE_REFERENCE_IMAGES,
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        // Şema 9'a izin verse de en fazla 4 gönderilir: kare 4 görsel 4.096 tokenlık ücretsiz havuza sığar.
        // fal "At least one reference image, video, or audio must be provided" der: başlangıç/bitiş kareleri referans
        // sayılmaz. Video düzenlemesinde başka referans yoksa iki kare referans olarak da gönderilir.
        reference_image_urls:
          imageList(ctx, H3_FREE_REFERENCE_IMAGES) ??
          (ctx.startFrameUrl ? [ctx.startFrameUrl, ctx.endFrameUrl].filter((url): url is string => Boolean(url)) : undefined),
        // fal şeması: image_url başlangıç, end_image_url bitiş karesi (video düzenlemede parça bu iki kare arasında üretilir).
        image_url: ctx.startFrameUrl,
        end_image_url: ctx.endFrameUrl,
        reference_video_urls: ctx.videoUrl ? [ctx.videoUrl] : undefined,
        duration: ctx.durationSec ?? 5,
        aspect_ratio: pickRatio(ctx.aspectRatio, ['21:9', ...WIDE_RATIOS], 'adaptive'),
        resolution: LOWEST_RESOLUTION.toUpperCase(),
        prompt_expansion_mode: 'balanced',
        seed: ctx.seed,
        // Panelden ses bırakıldıysa film müziği olarak sabitlenir.
        target_audio_url: ctx.audioUrl,
      }),
  },
  minimaxT2V(
    'minimax-h3-max-t2v',
    'minimax/h3-max/text-to-video',
    'MiniMax H3 Max Text-to-Video',
    'Metinden video; panelden ses bırakılırsa hedef ses olarak kullanır.',
  ),
  minimaxT2V(
    'minimax-h3-max-turbo-t2v',
    'minimax/h3-max-turbo/text-to-video',
    'MiniMax H3 Max Turbo Text-to-Video',
    'H3 Max’in hızlı sürümü.',
  ),
  {
    key: 'ltx-2.3-audio2v',
    endpointId: 'fal-ai/ltx-2.3/audio-to-video',
    label: 'LTX 2.3 Audio-to-Video',
    description: 'Panelden bırakılan sese (2–20 sn) uygun video üretir; süre sesten gelir.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ guidance: true, aspectRatio: true, requiresAudio: true }),
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        audio_url: ctx.audioUrl,
        image_url: firstImage(ctx),
        aspect_ratio: pickRatio(ctx.aspectRatio, ['16:9', '9:16'], 'auto'),
        guidance_scale: ctx.guidanceScale,
      }),
  },
  {
    key: 'kling-o3-pro-v2v-edit',
    endpointId: 'fal-ai/kling-video/o3/pro/video-to-video/edit',
    label: 'Kling O3 Pro Video Edit',
    description: 'Panelden bırakılan videoyu prompt ve referans görsellerle düzenler.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ requiresVideo: true, multiImage: true }),
    // fal şeması: prompt maxLength 2500.
    maxPromptLength: 2500,
    // DOĞRULANMADI: duration / aspect_ratio / ses alanları şema sayfasında görünmüyordu.
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        video_url: ctx.videoUrl,
        image_urls: imageList(ctx, 4),
      }),
  },
  {
    key: 'kling-v3-pro-motion',
    endpointId: 'fal-ai/kling-video/v3/pro/motion-control',
    label: 'Kling 3.0 Pro Motion Control',
    description: 'Referans videodaki hareketi görseldeki karaktere/ürüne aktarır.',
    kinds: VIDEO_KINDS,
    output: 'video',
    capabilities: caps({ requiresImage: true, requiresVideo: true }),
    // DOĞRULANMADI: duration / aspect_ratio alanları şema sayfasında görünmüyordu.
    buildInput: (ctx) =>
      compact({
        prompt: ctx.prompt,
        image_url: firstImage(ctx),
        video_url: ctx.videoUrl,
        character_orientation: 'image',
        keep_original_sound: ctx.withAudio ?? true,
      }),
  },
];

export const MODEL_CATALOG: CatalogModel[] = [...IMAGE_MODELS, ...VIDEO_MODELS];

/**
 * Her tür için varsayılan model (normal mod, sihirbazlar). `FAL_MODEL_*` ortam değişkenleri bunları değiştirebilir.
 * Görsel isteyen varsayılanlar, görsel yoksa `fallbackWithoutImage` ile metinden üreten kardeşine düşer
 * (Seedream Pro Edit → Seedream Pro, GPT 2.6 Sunburst Edit → GPT 2.6 Sunburst).
 * Videolar MiniMax H3 Max reference-to-video ile üretilir: referans görselleri (yemek, mekân) sahneye koyar ve
 * sesini kendisi üretir; referans yoksa metinden üretir. (H3 Max text-to-video ucunun kendi sesi yoktur.)
 */
const DEFAULT_KEYS: Record<GenerationKind, string> = {
  product_image: env.FAL_MODEL_PRODUCT_IMAGE ?? 'seedream-5-pro-edit',
  campaign_image: env.FAL_MODEL_CAMPAIGN_IMAGE ?? 'gpt-image-2.6-sunburst-edit',
  // Kampanya ve sosyal medya videoları: seçilen yemeklerin / yüklenen fotoğrafların kendisini referans alan
  // reference-to-video. Tek görseli canlandırmak (image-to-video) yalnızca yavaş bir yaklaşma üretiyordu.
  campaign_video: env.FAL_MODEL_CAMPAIGN_VIDEO ?? 'minimax-h3-max-ref2v',
  // Sosyal medya görselleri: gerçek yemeği koruyan, 4:5 ve 9:16'yı doğrudan üreten Nano Banana 2.1 Edit (2K).
  // GPT Image'in 4:5 seçeneği yoktu (3:4 üretip Instagram'da kırpılıyordu). Referans yoksa metinden görsele düşer.
  social_image: env.FAL_MODEL_SOCIAL_IMAGE ?? 'nano-banana-2.1-edit',
  // Reels / reklam videosu ürün ve mekân fotoğraflarından üretilir; yazı ve logo videoya değil kapak görseline konur.
  social_video: env.FAL_MODEL_SOCIAL_VIDEO ?? 'minimax-h3-max-ref2v',
  // Marka kimliğinde model ürüne göre seçilir (BRANDING_DEFAULT_MODEL, src/shared/branding-models.ts).
  // Buradaki değer yalnızca türün genel varsayılanıdır: testte en çok üründe birinci olan Nano Banana 2.
  brand_concept: env.FAL_MODEL_BRAND_CONCEPT ?? 'nano-banana-2-edit',
  brand_mockup: env.FAL_MODEL_BRAND_MOCKUP ?? 'nano-banana-2-edit',
};

/**
 * Opsiyonel ikinci aşama: video → sesli video.
 * Yalnızca native ses üretmeyen video modelleri için ve endpointId tanımlıysa kullanılır. Şu an kapalı:
 * varsayılan video modelleri sesi kendileri üretiyor. Açmak için buraya bir fal endpoint id'si yazın.
 */
export const VIDEO_AUDIO_MODEL: {
  endpointId: string | undefined;
  buildInput: (ctx: { videoUrl: string; prompt: string }) => Record<string, unknown>;
} = {
  // Varsayılan video modelleri sesi kendileri üretir; FAL_MODEL_VIDEO_AUDIO tanımlıysa ikinci aşama açılır.
  endpointId: env.FAL_MODEL_VIDEO_AUDIO,
  buildInput: (ctx: { videoUrl: string; prompt: string }): Record<string, unknown> =>
    compact({ video_url: ctx.videoUrl, prompt: ctx.prompt }),
};

export const DEFAULT_ASPECT_RATIO: Record<GenerationKind, AspectRatio> = {
  product_image: '1:1',
  // feast kampanya görseli 1200x896 (GPT_IMAGE_SIZE['4:3']).
  campaign_image: '4:3',
  campaign_video: '9:16',
  social_image: '4:5',
  social_video: '9:16',
  brand_concept: '1:1',
  brand_mockup: '4:5',
};

// ---------------------------------------------------------------------------
// Erişim
// ---------------------------------------------------------------------------

export function getCatalogModel(key: string | null | undefined): CatalogModel | undefined {
  return key ? MODEL_CATALOG.find((model) => model.key === key) : undefined;
}

export function modelsForKind(kind: GenerationKind): CatalogModel[] {
  return MODEL_CATALOG.filter((model) => model.kinds.includes(kind));
}

/** .env değeri katalog anahtarı veya endpoint id olabilir. */
export function defaultModel(kind: GenerationKind): CatalogModel {
  const wanted = DEFAULT_KEYS[kind];
  const found =
    MODEL_CATALOG.find((m) => m.kinds.includes(kind) && (m.key === wanted || m.endpointId === wanted)) ??
    modelsForKind(kind)[0];
  if (!found) throw new HttpError(500, 'MODEL_NOT_CONFIGURED', `No fal model configured for "${kind}"`);
  return found;
}

/** Kullanıcının seçtiği modeli doğrular; seçim yoksa varsayılanı döner. */
export function resolveModel(kind: GenerationKind, key?: string): CatalogModel {
  if (!key) return defaultModel(kind);
  const model = getCatalogModel(key);
  if (!model || !model.kinds.includes(kind)) {
    throw new HttpError(400, 'MODEL_NOT_ALLOWED', `Model "${key}" is not available for ${kind}`);
  }
  return model;
}

export function toModelOptionDTO(model: CatalogModel): ModelOptionDTO {
  return {
    key: model.key,
    label: model.label,
    description: model.description,
    endpointId: model.endpointId,
    kinds: model.kinds,
    defaultFor: model.kinds.filter((kind) => defaultModel(kind).key === model.key),
    capabilities: model.capabilities,
    // Ses ya modelin kendisinden ya da VIDEO_AUDIO_MODEL ile ikinci aşamadan gelir.
    producesAudio: model.output === 'video' && (model.capabilities.nativeAudio || Boolean(VIDEO_AUDIO_MODEL.endpointId)),
  };
}
