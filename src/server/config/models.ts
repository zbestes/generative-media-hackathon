import { env } from './env';
import type { AspectRatio } from '../../shared/schemas';
import type { GenerationKind } from '../../shared/types';

/**
 * fal.ai model kayıt defteri.
 *
 * Hangi modellerin kullanılacağı henüz belirlenmedi. Model seçildiğinde:
 *   1. endpoint id'yi .env'ye yazın (ör. FAL_MODEL_PRODUCT_IMAGE=fal-ai/<model>)
 *   2. gerekiyorsa buildInput fonksiyonunu o modelin input şemasına göre özelleştirin
 *      (her modelin parametre adları farklı olabilir: image_size / aspect_ratio, duration vs.)
 *
 * Tüm üretim akışı (kuyruk, durum takibi, indirme) bu dosyadan bağımsız çalışır.
 */

export interface ModelInputContext {
  prompt: string;
  negativePrompt?: string;
  /** image-to-image / image-to-video için kaynak görsel (fal storage veya public URL) */
  imageUrl?: string;
  /** Panelden sürüklenen ek referans görseller (çoklu görsel destekleyen modeller için) */
  referenceImageUrls?: string[];
  /** Referans video (video-to-video modelleri için) */
  videoUrl?: string;
  /** Referans ses (ör. müzik / seslendirme) */
  audioUrl?: string;
  aspectRatio: AspectRatio;
  seed?: number;
  guidanceScale?: number;
  strength?: number;
  durationSec?: number;
  withAudio?: boolean;
  audioPrompt?: string;
}

export interface ModelDefinition {
  /** fal endpoint id — tanımsızsa live modda üretim MODEL_NOT_CONFIGURED hatası verir */
  endpointId: string | undefined;
  output: 'image' | 'video';
  buildInput: (ctx: ModelInputContext) => Record<string, unknown>;
}

function compact(input: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined && value !== null && value !== ''),
  );
}

/** Genel görsel input'u — model seçilince güncellenecek. */
function genericImageInput(ctx: ModelInputContext): Record<string, unknown> {
  const images = [ctx.imageUrl, ...(ctx.referenceImageUrls ?? [])].filter((url): url is string => Boolean(url));
  return compact({
    prompt: ctx.prompt,
    negative_prompt: ctx.negativePrompt,
    image_url: images[0],
    // Çoklu referans destekleyen (edit / compose) modeller için
    image_urls: images.length > 1 ? images : undefined,
    strength: images.length ? ctx.strength : undefined,
    aspect_ratio: ctx.aspectRatio,
    seed: ctx.seed,
    guidance_scale: ctx.guidanceScale,
    num_images: 1,
    output_format: 'png',
    enable_safety_checker: true,
  });
}

/** Genel video input'u — model seçilince güncellenecek. */
function genericVideoInput(ctx: ModelInputContext): Record<string, unknown> {
  return compact({
    prompt: ctx.prompt,
    negative_prompt: ctx.negativePrompt,
    image_url: ctx.imageUrl ?? ctx.referenceImageUrls?.[0],
    video_url: ctx.videoUrl,
    audio_url: ctx.audioUrl,
    aspect_ratio: ctx.aspectRatio,
    duration: ctx.durationSec ? String(ctx.durationSec) : undefined,
    seed: ctx.seed,
    // Native ses üretebilen video modelleri için. Ayrı ses modeli kullanılıyorsa false gönderilir.
    generate_audio: ctx.withAudio,
  });
}

export const MODELS: Record<GenerationKind, ModelDefinition> = {
  product_image: {
    endpointId: env.FAL_MODEL_PRODUCT_IMAGE,
    output: 'image',
    buildInput: genericImageInput,
  },
  campaign_image: {
    endpointId: env.FAL_MODEL_CAMPAIGN_IMAGE,
    output: 'image',
    buildInput: genericImageInput,
  },
  campaign_video: {
    endpointId: env.FAL_MODEL_CAMPAIGN_VIDEO,
    output: 'video',
    buildInput: genericVideoInput,
  },
};

/**
 * Opsiyonel ikinci aşama: video → sesli video.
 * FAL_MODEL_VIDEO_AUDIO tanımlıysa, "sesli" istenen kampanya videoları önce sessiz üretilir,
 * ardından bu modelle ses eklenir. Tanımlı değilse video modelinin native sesine güvenilir.
 */
export const VIDEO_AUDIO_MODEL = {
  endpointId: env.FAL_MODEL_VIDEO_AUDIO,
  buildInput: (ctx: { videoUrl: string; prompt: string }): Record<string, unknown> =>
    compact({ video_url: ctx.videoUrl, prompt: ctx.prompt }),
};

export const DEFAULT_ASPECT_RATIO: Record<GenerationKind, AspectRatio> = {
  product_image: '1:1',
  campaign_image: '4:5',
  campaign_video: '9:16',
};
