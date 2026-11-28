import { BRANDING_ITEMS, brandingAspectRatio, type BrandingItem } from '../../shared/branding';
import type { AspectRatio } from '../../shared/schemas';
import { SOCIAL_AD_RATIOS, socialAspectRatio, type SocialFormat } from '../../shared/social';
import type { GenerationKind } from '../../shared/types';
import { DEFAULT_ASPECT_RATIO } from '../config/models';

/**
 * İçerik hatları: her içerik biçimi (menü fotoğrafı, kampanya, Instagram post/Story/Reels, reklam videosu ve her
 * marka ürünü) için hangi aşamalardan geçtiği tek yerde tanımlıdır. Kuyruğa alma (generation.service) bitirme
 * aşamasını, oranı ve yazı kuralını buradan okur; GET /api/pipelines aynı listeyi döndürür.
 *
 * Aşamalar, sırayla:
 *  - source_photo:       ürünün gerçek fotoğrafı kaynak olarak verilir (yemek uydurulmaz)
 *  - collect_references: seçilen yemek/mekân/logo fotoğrafları rolleriyle birlikte modele gider
 *  - trending_hook:      trend hattı (services/trends) amaç için en güçlü kancayı seçer
 *  - cover_image:        video biçimlerinde, başlığın yazıldığı kapak görseli ayrıca üretilir
 *  - generate:           fal modeli (türün varsayılanı, config/models.ts)
 *  - audio:              sesi olmayan video modelinde, FAL_MODEL_VIDEO_AUDIO tanımlıysa ikinci fal aşaması
 *  - finish_overlay:     Türkçe kanca yazısı ve bitiş kartı videoya bindirilir (lib/video-finish.ts)
 *  - concept / mockup:   marka ürününde önce düz sunum, sonra ondan gerçekçi ürün çekimi
 */
export const PIPELINE_STAGES = [
  'source_photo',
  'collect_references',
  'trending_hook',
  'cover_image',
  'generate',
  'audio',
  'finish_overlay',
  'concept',
  'mockup',
] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export type PipelineGroup = 'menu' | 'campaign' | 'social' | 'branding';

/** Bitmiş videonun yazıları nereden gelir. */
export interface OverlayRule {
  /** headline: sahibin yazdığı başlık, yoksa trend kancasının Türkçe şablonu; campaign_title: kampanyanın adı */
  hook: 'headline_or_hook' | 'campaign_title';
  endCard: 'restaurant_name';
}

export interface ContentPipeline {
  id: string;
  group: PipelineGroup;
  /** Bu hattın ürettiği üretim türleri, sırayla (ör. Reels: kapak görseli, sonra video) */
  kinds: readonly GenerationKind[];
  /** Çıktı oranları; birden çok ise kullanıcı seçer (reklam videosu) */
  aspectRatios: readonly AspectRatio[];
  stages: readonly PipelineStage[];
  overlay: OverlayRule | null;
  /** Hattın uyguladığı kurallar, kısa (arayüz ve belge için) */
  rules: readonly string[];
}

const VIDEO_OVERLAY: OverlayRule = { hook: 'headline_or_hook', endCard: 'restaurant_name' };

const SOCIAL_PIPELINES: Record<SocialFormat, ContentPipeline> = {
  instagram_post: {
    id: 'instagram_post',
    group: 'social',
    kinds: ['social_image'],
    aspectRatios: [socialAspectRatio('instagram_post')],
    stages: ['collect_references', 'generate'],
    overlay: null,
    rules: [
      'Turkish headline drawn by the image model, quoted and copied letter by letter, rendered once',
      'Nano Banana 2.1 Edit at 2K in a native 4:5 frame; no restaurant name or hex codes in the prompt',
      'Real dish photos reproduced faithfully; logo placed once, small',
      'Gemini first reads the dish and venue photos and the owner notes, and plans a dish-specific action (falls back to the template)',
    ],
  },
  instagram_story: {
    id: 'instagram_story',
    group: 'social',
    kinds: ['social_image'],
    aspectRatios: [socialAspectRatio('instagram_story')],
    stages: ['collect_references', 'generate'],
    overlay: null,
    rules: ['Top and bottom eighth kept free for the Story interface', 'Turkish headline drawn by the image model', 'Gemini first reads the dish and venue photos and the owner notes, and plans a dish-specific action (falls back to the template)'],
  },
  instagram_reels: {
    id: 'instagram_reels',
    group: 'social',
    kinds: ['social_image', 'social_video'],
    aspectRatios: [socialAspectRatio('instagram_reels')],
    stages: ['collect_references', 'cover_image', 'trending_hook', 'generate', 'audio', 'finish_overlay'],
    overlay: VIDEO_OVERLAY,
    rules: [
      'Cover image carries the headline and logo; the video itself is generated without text',
      'Creator scenario: hook in the first second, build, payoff; 10 s clips cut every few seconds',
      'Turkish hook text burned in for the first seconds, restaurant name as end card',
      'Gemini first reads the dish and venue photos and the owner notes, and plans a dish-specific action (falls back to the template)',
    ],
  },
  ad_video: {
    id: 'ad_video',
    group: 'social',
    kinds: ['social_image', 'social_video'],
    aspectRatios: [...SOCIAL_AD_RATIOS],
    stages: ['collect_references', 'cover_image', 'trending_hook', 'generate', 'audio', 'finish_overlay'],
    overlay: VIDEO_OVERLAY,
    rules: ['Ratio by placement (9:16 Reels/Stories, 1:1 feed, 16:9 YouTube)', 'Same creator scenario and burned-in Turkish text as Reels'],
  },
};

const MENU_AND_CAMPAIGN: ContentPipeline[] = [
  {
    id: 'menu_photo',
    group: 'menu',
    kinds: ['product_image'],
    aspectRatios: [DEFAULT_ASPECT_RATIO.product_image],
    stages: ['source_photo', 'generate'],
    overlay: null,
    rules: ['Edit the real dish photo: change only surface, background, light; keep the food', 'No text, hands or people'],
  },
  {
    id: 'campaign_image',
    group: 'campaign',
    kinds: ['campaign_image'],
    aspectRatios: [DEFAULT_ASPECT_RATIO.campaign_image],
    stages: ['collect_references', 'generate'],
    overlay: null,
    rules: ['Featured dishes reproduced from their photos', 'No text; a calm area is left for the headline'],
  },
  {
    id: 'campaign_video',
    group: 'campaign',
    kinds: ['campaign_video'],
    aspectRatios: [DEFAULT_ASPECT_RATIO.campaign_video],
    stages: ['collect_references', 'trending_hook', 'generate', 'audio', 'finish_overlay'],
    overlay: { hook: 'campaign_title', endCard: 'restaurant_name' },
    rules: ['Reference-to-video from the dish photos, creator scenario', 'Campaign name burned in at the start, restaurant name as end card'],
  },
];

function brandingPipeline(item: BrandingItem): ContentPipeline {
  return {
    id: `brand_${item}`,
    group: 'branding',
    kinds: ['brand_concept', 'brand_mockup'],
    aspectRatios: [brandingAspectRatio(item)],
    stages: ['collect_references', 'concept', 'mockup'],
    overlay: null,
    rules: ['Existing logo kept exactly when given', 'Mockup made from the approved concept on a realistic surface'],
  };
}

export const PIPELINES: readonly ContentPipeline[] = [
  ...MENU_AND_CAMPAIGN,
  ...Object.values(SOCIAL_PIPELINES),
  ...BRANDING_ITEMS.map(brandingPipeline),
];

export function socialPipeline(format: SocialFormat): ContentPipeline {
  return SOCIAL_PIPELINES[format];
}

export function campaignVideoPipeline(): ContentPipeline {
  return MENU_AND_CAMPAIGN.find((pipeline) => pipeline.id === 'campaign_video')!;
}

export function getPipeline(id: string): ContentPipeline | undefined {
  return PIPELINES.find((pipeline) => pipeline.id === id);
}
