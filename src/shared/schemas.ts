import { z } from 'zod';
import { FEAST_ALLERGENS, FEAST_BADGES } from './feast';
import {
  BRANDING_COLOR_PREFERENCES,
  BRANDING_EXTRA_MAX,
  BRANDING_FIELD_MAX,
  BRANDING_ITEMS,
  BRANDING_ITEM_QUESTIONS,
  BRANDING_LOGO_PLACEMENTS,
  BRANDING_MAX_COLORS,
  BRANDING_MENU_MAX_LINES,
  BRANDING_NAME_MAX,
  BRANDING_OTHER_MAX,
  BRANDING_OUTPUTS,
  BRANDING_PATTERNS,
  BRANDING_REFERENCE_ROLES,
  BRANDING_REFERENCE_TYPES,
  BRANDING_SLOGAN_MAX,
  BRANDING_STYLES,
  BRANDING_TEXT_MAX,
  HEX_COLOR,
  brandingMenuLines,
  brandingTextFields,
  type BrandingTextField,
} from './branding';
import {
  SOCIAL_AD_RATIOS,
  SOCIAL_ANIMATIONS,
  SOCIAL_CAMERA_MOVES,
  SOCIAL_CASTS,
  SOCIAL_EDITS,
  SOCIAL_END_CARDS,
  SOCIAL_END_CARD_TEXT_MAX,
  SOCIAL_EXTRA_MAX,
  SOCIAL_FORMATS,
  SOCIAL_GOALS,
  SOCIAL_HEADLINE_MAX,
  SOCIAL_HIGHLIGHT_MAX,
  SOCIAL_MUSIC,
  SOCIAL_OCCASIONS,
  SOCIAL_REFERENCE_ROLES,
  SOCIAL_STYLES,
} from './social';
import { THEME_IDS } from './themes';

/** İstemci formları ve sunucu doğrulaması aynı şemaları kullanır. */

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: emailSchema,
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
});

/** fal API anahtarı "<key_id>:<key_secret>" biçimindedir (https://fal.ai/dashboard/keys). */
export const falKeySchema = z.object({
  falApiKey: z
    .string()
    .trim()
    .min(10)
    .max(256)
    .regex(/^[^\s:]+:[^\s:]+$/),
});
export type FalKeyInput = z.infer<typeof falKeySchema>;

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export const createProjectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  feastApiKey: z.string().trim().min(4).max(512),
});

// ---------------------------------------------------------------------------
// İçerik kütüphanesi (yüklenen dosyalar)
// ---------------------------------------------------------------------------

export const ASSET_KINDS = ['image', 'video', 'audio'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

export const ASSET_MIME_TYPES: Record<AssetKind, readonly string[]> = {
  image: ['image/jpeg', 'image/png', 'image/webp'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
  audio: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/webm'],
};

export const MAX_ASSET_BYTES = 50 * 1024 * 1024;
export const MAX_ASSETS_PER_UPLOAD = 10;

export function assetKindFromMime(mime: string | null | undefined): AssetKind | null {
  const normalized = mime?.split(';')[0].trim().toLowerCase();
  if (!normalized) return null;
  return ASSET_KINDS.find((kind) => ASSET_MIME_TYPES[kind].includes(normalized)) ?? null;
}

/** Panelden sürüklenip üretim isteğine eklenen öğe. */
export const MEDIA_REF_TYPES = ['asset', 'product', 'generation'] as const;
export const mediaRefSchema = z.object({
  type: z.enum(MEDIA_REF_TYPES),
  id: z.string().min(1).max(64),
});
export type MediaRef = z.infer<typeof mediaRefSchema>;

export const MAX_REFERENCES = 6;
const referencesSchema = z.array(mediaRefSchema).max(MAX_REFERENCES).default([]);

export const setSourceSchema = z.object({ ref: mediaRefSchema });

/** Restoran görseli veya logo: kütüphanedeki bir dosya ya da üretilmiş görsel (menü ürünü olamaz). */
const restaurantImageRefSchema = z.object({ type: z.enum(['asset', 'generation']), id: z.string().min(1).max(64) });
export const MAX_VENUE_IMAGES = 3;

// ---------------------------------------------------------------------------
// Generation (normal / gelişmiş mod)
// ---------------------------------------------------------------------------

export const ASPECT_RATIOS = ['1:1', '4:5', '3:4', '4:3', '16:9', '9:16'] as const;
export type AspectRatio = (typeof ASPECT_RATIOS)[number];

const normalRequestSchema = z.object({
  mode: z.literal('normal'),
  themeId: z.enum(THEME_IDS),
  /** Kullanıcının kısa ek notu (kampanyalar); menü görseli üretiminde yoktur */
  note: z.string().trim().max(300).optional(),
  references: referencesSchema,
  /** Boşsa türün varsayılan oranı (menü stüdyosunda seçilebilir) */
  aspectRatio: z.enum(ASPECT_RATIOS).optional(),
  /** Model kataloğundaki anahtar; boşsa türün varsayılan modeli (menü stüdyosunda seçilebilir) */
  modelKey: z.string().trim().min(1).max(100).optional(),
  /** Menü: restoranın kendi fotoğrafları; üretilen görsele yalnızca ambiyansı taşınır, arka plan olarak kullanılmaz */
  venueImages: z.array(restaurantImageRefSchema).max(MAX_VENUE_IMAGES).default([]),
  /** Menü: restoran logosu; yalnızca tabak kenarı, bardak, peçete gibi doğal bir yer varsa kullanılır */
  logo: restaurantImageRefSchema.optional(),
});

const advancedRequestSchema = z.object({
  mode: z.literal('advanced'),
  /**
   * {{product}}, {{description}}, {{category}}, {{restaurant}}, {{campaign}} değişkenlerini
   * ve referanslar için @1, @2... işaretlerini destekler.
   */
  prompt: z.string().trim().min(3).max(4000),
  references: referencesSchema,
  /** Model kataloğundaki anahtar (src/server/config/models.ts). Boşsa türün varsayılan modeli. */
  modelKey: z.string().trim().min(1).max(100).optional(),
  themeId: z.enum(THEME_IDS).optional(),
  negativePrompt: z.string().trim().max(1000).optional(),
  aspectRatio: z.enum(ASPECT_RATIOS).default('1:1'),
  seed: z.number().int().min(0).max(4_294_967_295).optional(),
  guidanceScale: z.number().min(1).max(20).optional(),
  /** image-to-image: kaynak görsele ne kadar sadık kalınacağı (0 = çok sadık, 1 = serbest) */
  strength: z.number().min(0).max(1).optional(),
  useSourceImage: z.boolean().default(true),
  /**
   * Görsele yazı çizilecek (sosyal medya başlığı). GPT Image modelleri bu durumda 'medium' kalitede üretir:
   * OpenAI rehberine göre kalite küçük harflerin okunurluğunu belirler ("such as texture or small lettering").
   */
  textInImage: z.boolean().optional(),
  /** Modelin kalite katmanı: 'high' = orta kalite / 2K (küçük yazılı marka tasarımları). Boşsa en düşük. */
  detail: z.enum(['standard', 'high']).optional(),
});

export const generationRequestSchema = z.discriminatedUnion('mode', [
  normalRequestSchema,
  advancedRequestSchema,
]);
export type GenerationRequest = z.infer<typeof generationRequestSchema>;

/**
 * Menü görseli üretimi yalnızca normal modda yapılır (gelişmiş mod kampanyalara özgü) ve ek not almaz:
 * prompt tema, restoran görselleri ve logodan kurulur. Eski istemcilerin gönderdiği `note` yok sayılır.
 */
export const productGenerationRequestSchema = normalRequestSchema.omit({ note: true });
export type ProductGenerationRequest = z.infer<typeof productGenerationRequestSchema>;
export type GenerationRequestInput = z.input<typeof generationRequestSchema>;

export const generateProductsSchema = z.object({
  request: productGenerationRequestSchema,
  /** Boşsa projedeki tüm ürünler için üretim yapılır */
  productIds: z.array(z.string()).optional(),
});

export const generateSingleSchema = z.object({
  request: productGenerationRequestSchema,
});

export const selectGenerationSchema = z.object({
  generationId: z.string().min(1),
});

// ---------------------------------------------------------------------------
// Campaigns
// ---------------------------------------------------------------------------

const dateSchema = z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected YYYY-MM-DD');

/** Kampanya sihirbazındaki hazır fikirler: art director sahneyi buna göre kurar (campaign-creative.service). */
export const CAMPAIGN_INTENTS = ['weekend', 'newDish', 'happyHour', 'lunch', 'special'] as const;
export type CampaignIntent = (typeof CAMPAIGN_INTENTS)[number];

/** feast POST /campaigns sınırlarıyla uyumlu (başlık ≤80, açıklama ≤300). Tarihler feast'e gönderirken zorunlu. */
export const createCampaignSchema = z
  .object({
    title: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional(),
    intent: z.enum(CAMPAIGN_INTENTS).optional(),
    /** Görsele rozet olarak basılan somut fırsat; boşsa rozet yok */
    offer: z.string().trim().max(60).optional(),
    startsAt: dateSchema.optional(),
    endsAt: dateSchema.optional(),
  })
  .refine((c) => !c.startsAt || !c.endsAt || c.endsAt >= c.startsAt, {
    path: ['endsAt'],
    message: 'End date must be on or after the start date',
  });

export const VIDEO_DURATIONS = [5, 10] as const;

/**
 * Bitmiş videoya bindirilen yazılar (server/pipelines/overlay.ts kurar, lib/video-finish.ts basar).
 * Renk yalnızca #rrggbb olabilir.
 */
export const videoOverlaySchema = z.object({
  hook: z.string().trim().max(60).nullable(),
  endCard: z.string().trim().max(60).nullable(),
  endCardColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),
  /** Bitiş kartı olarak logo: media klasörüne relatif yol (sosyal medya videosunda sahibin seçimi) */
  endCardLogo: z.string().max(300).nullable().optional(),
});
export type VideoOverlay = z.infer<typeof videoOverlaySchema>;

export const videoOptionsSchema = z.object({
  durationSec: z.union([z.literal(5), z.literal(10)]).default(5),
  withAudio: z.boolean().default(true),
  /** Müzik / ses efekti / seslendirme tarifi */
  audioPrompt: z.string().trim().max(500).optional(),
  overlay: videoOverlaySchema.optional(),
});
export type VideoOptions = z.infer<typeof videoOptionsSchema>;
export type VideoOptionsInput = z.input<typeof videoOptionsSchema>;

export const generateCampaignMediaSchema = z.object({
  kind: z.enum(['image', 'video']),
  request: generationRequestSchema,
  video: videoOptionsSchema.optional(),
});

// ---------------------------------------------------------------------------
// Ürün metni (feast'e yazılabilen alanlar)
// ---------------------------------------------------------------------------

export const productTextSchema = z.object({
  description: z.string().trim().min(1).max(1000),
  badges: z.array(z.enum(FEAST_BADGES)).max(FEAST_BADGES.length),
  allergens: z.array(z.enum(FEAST_ALLERGENS)).max(FEAST_ALLERGENS.length),
});
export type ProductText = z.infer<typeof productTextSchema>;

// ---------------------------------------------------------------------------
// Sosyal medya içeriği (Instagram post / story / reels, reklam videosu)
// ---------------------------------------------------------------------------

/**
 * Restoran sahibinin sihirbazda yaptığı seçimler. Prompt yazılmaz: sunucu bu seçimleri
 * hazır İngilizce şablonlarla birleştirir; başlık metni (Türkçe) olduğu gibi korunur.
 */
export const socialBriefSchema = z.object({
  format: z.enum(SOCIAL_FORMATS),
  goal: z.enum(SOCIAL_GOALS),
  /** Yalnızca "özel gün paylaşımı"nda: hangi gün (diğer amaçlarda yok sayılır) */
  occasion: z.enum(SOCIAL_OCCASIONS).optional(),
  style: z.enum(SOCIAL_STYLES),
  /** Yalnızca reklam videosunda: yayın yerine göre oran */
  adRatio: z.enum(SOCIAL_AD_RATIOS).optional(),
  /** Sıra korunur: prompt'taki "Image 1, Image 2..." bu sırayı izler. */
  references: z
    .array(
      z.object({
        role: z.enum(SOCIAL_REFERENCE_ROLES),
        type: z.enum(['asset', 'product', 'generation']),
        id: z.string().min(1).max(64),
      }),
    )
    .max(MAX_REFERENCES)
    .default([]),
  /** Görselde/videoda aynen yazılacak metin */
  headline: z.string().trim().max(SOCIAL_HEADLINE_MAX).optional(),
  /** Vurgulanacak ürün veya özellik */
  highlight: z.string().trim().max(SOCIAL_HIGHLIGHT_MAX).optional(),
  extra: z.string().trim().max(SOCIAL_EXTRA_MAX).optional(),
  video: z
    .object({
      durationSec: z.union([z.literal(5), z.literal(10)]).default(5),
      camera: z.enum(SOCIAL_CAMERA_MOVES).default('auto'),
      music: z.enum(SOCIAL_MUSIC).default('upbeat'),
      animation: z.enum(SOCIAL_ANIMATIONS).default('real'),
      edit: z.enum(SOCIAL_EDITS).default('auto'),
      cast: z.enum(SOCIAL_CASTS).default('auto'),
      slowMotion: z.boolean().default(false),
      endCard: z.enum(SOCIAL_END_CARDS).default('restaurant_name'),
      /** endCard 'custom' iken videonun sonunda yazacak metin */
      endCardText: z.string().trim().max(SOCIAL_END_CARD_TEXT_MAX).optional(),
    })
    .optional(),
});
export type SocialBrief = z.infer<typeof socialBriefSchema>;
export type SocialBriefInput = z.input<typeof socialBriefSchema>;

/** Sosyal medya videosu düzenleme: seçilen aralık (saniye) ve yeniden üretimde isteğe bağlı not. */
export const videoRangeEditSchema = z.object({
  start: z.number().min(0).max(60),
  end: z.number().positive().max(60),
  note: z.string().trim().max(300).optional(),
});

export const generateSocialSchema = z.object({
  brief: socialBriefSchema,
  /** Video formatlarında önce kapak görseli ('image'), ardından ondan video ('video') üretilir. */
  /**
   * 'keyframe': animasyonlu videoda önce yazısız stil karesi üretilir; video, styleFrameId ile o kareyi 1. referans alır
   * ve her çekimi o görünümde tutar.
   */
  output: z.enum(['image', 'video', 'keyframe']),
  /** Videonun başlangıç karesi olacak, tamamlanmış sosyal medya görseli */
  sourceGenerationId: z.string().min(1).max(64).optional(),
  /** Animasyonlu video: tamamlanmış stil karesi (output 'keyframe') */
  styleFrameId: z.string().min(1).max(64).optional(),
});

// ---------------------------------------------------------------------------
// Marka kimliği (Branding Studio)
// ---------------------------------------------------------------------------

/**
 * Restoran sahibinin marka sihirbazındaki seçimleri. Prompt yazılmaz: sunucu bunları hazır İngilizce
 * şablonlarla birleştirir; marka adı, slogan ve yazılar (Türkçe) olduğu gibi korunur.
 */
export const brandingBriefSchema = z
  .object({
    item: z.enum(BRANDING_ITEMS),
    /** item = 'other' iken kullanıcının yazdığı ürün */
    otherItem: z.string().trim().max(BRANDING_OTHER_MAX).optional(),
    style: z.enum(BRANDING_STYLES),
    brandName: z.string().trim().min(1).max(BRANDING_NAME_MAX),
    colors: z.array(z.string().regex(HEX_COLOR)).max(BRANDING_MAX_COLORS).default([]),
    slogan: z.string().trim().max(BRANDING_SLOGAN_MAX).optional(),
    /**
     * Sıra korunur. 'restaurant_logo': feast profilindeki logo (id: RESTAURANT_LOGO_REF_ID).
     * 'asset' yükleme, 'product' menü fotoğrafı, 'generation' daha önce üretilmiş görsel (kütüphaneden seçilir).
     */
    references: z
      .array(
        z.object({
          role: z.enum(BRANDING_REFERENCE_ROLES),
          type: z.enum(BRANDING_REFERENCE_TYPES),
          id: z.string().min(1).max(64),
        }),
      )
      .max(MAX_REFERENCES)
      .default([]),
    /** Ürüne özel soruların cevapları (BRANDING_ITEM_QUESTIONS) */
    answers: z.record(z.string(), z.string()).default({}),
    colorPreference: z.enum(BRANDING_COLOR_PREFERENCES).default('brand_colors'),
    /** Tasarımda aynen yazılacak metin (kendi alanları olmayan ürünlerde) */
    texts: z.string().trim().max(BRANDING_TEXT_MAX).optional(),
    /** Ürüne özel yazı alanları (BRANDING_TEXT_FIELDS): kartvizitte iletişim, menüde yemek satırları */
    fields: z.record(z.string(), z.string().trim()).default({}),
    logoPlacement: z.enum(BRANDING_LOGO_PLACEMENTS).default('place_center'),
    pattern: z.enum(BRANDING_PATTERNS).default('pattern_none'),
    /** Yalnızca logo tasarımında: mevcut logo yeniden tasarlansın mı (varsayılan: korunur) */
    redesignLogo: z.boolean().default(false),
    extra: z.string().trim().max(BRANDING_EXTRA_MAX).optional(),
    output: z.enum(BRANDING_OUTPUTS).default('both'),
    /** "Gelişmiş"te seçilen model; boşsa ürünün testteki en iyi modeli (BRANDING_DEFAULT_MODEL) */
    modelKey: z.string().trim().min(1).max(100).optional(),
  })
  .superRefine((brief, ctx) => {
    if (brief.item === 'other' && !brief.otherItem) {
      ctx.addIssue({ code: 'custom', path: ['otherItem'], message: 'Describe the item to design' });
    }
    const questions: Record<string, readonly string[]> = BRANDING_ITEM_QUESTIONS[brief.item];
    for (const [question, answer] of Object.entries(brief.answers)) {
      if (!questions[question]?.includes(answer)) {
        ctx.addIssue({ code: 'custom', path: ['answers', question], message: `Invalid answer for ${brief.item}` });
      }
    }
    const fields: readonly string[] = brandingTextFields(brief.item);
    for (const [field, value] of Object.entries(brief.fields)) {
      if (!fields.includes(field)) {
        ctx.addIssue({ code: 'custom', path: ['fields', field], message: `Unknown field for ${brief.item}` });
      } else if (value.length > BRANDING_FIELD_MAX[field as BrandingTextField]) {
        ctx.addIssue({ code: 'custom', path: ['fields', field], message: 'Too long' });
      }
    }
    if (brandingMenuLines(brief.fields.menuItems).length > BRANDING_MENU_MAX_LINES) {
      ctx.addIssue({ code: 'custom', path: ['fields', 'menuItems'], message: `At most ${BRANDING_MENU_MAX_LINES} lines` });
    }
  });
export type BrandingBrief = z.infer<typeof brandingBriefSchema>;
export type BrandingBriefInput = z.input<typeof brandingBriefSchema>;

export const generateBrandingSchema = z.object({
  brief: brandingBriefSchema,
  /** 'both' seçildiyse önce konsept, ardından ondan mockup ('mockup' + sourceGenerationId) üretilir. */
  stage: z.enum(['concept', 'mockup']),
  /** Mockup'a uygulanacak, tamamlanmış konsept tasarımı */
  sourceGenerationId: z.string().min(1).max(64).optional(),
});
