import type { AspectRatio } from './schemas';

/**
 * Sosyal medya içerik sihirbazının seçenekleri. İstemci adımları, sunucu doğrulaması ve
 * prompt şablonları (src/server/services/prompts.ts → buildSocialPrompt) bu listeleri paylaşır.
 */

export const SOCIAL_FORMATS = ['instagram_post', 'instagram_story', 'instagram_reels', 'ad_video'] as const;
export type SocialFormat = (typeof SOCIAL_FORMATS)[number];

export const SOCIAL_GOALS = ['product_promo', 'restaurant_promo', 'new_product', 'brand_awareness', 'special_day'] as const;
export type SocialGoal = (typeof SOCIAL_GOALS)[number];

/** "Özel gün paylaşımı" seçildiğinde sorulan gün; her birinin kendi somut sahnesi var (prompts.ts → SOCIAL_OCCASION_SCENE). */
export const SOCIAL_OCCASIONS = ['ramadan', 'eid', 'mothers_day', 'valentines', 'new_year', 'birthday', 'other'] as const;
export type SocialOccasion = (typeof SOCIAL_OCCASIONS)[number];

export const SOCIAL_STYLES = ['cinematic', 'minimal', 'playful', 'premium', 'traditional', 'street', 'fresh', 'retro', 'pop', 'flash'] as const;
export type SocialStyle = (typeof SOCIAL_STYLES)[number];

/** Yüklenen referans görselin rolü; prompt'ta her biri farklı anlatılır (logo köşeye, ürün kahraman...). */
export const SOCIAL_REFERENCE_ROLES = ['product', 'logo', 'venue', 'brand'] as const;
export type SocialReferenceRole = (typeof SOCIAL_REFERENCE_ROLES)[number];

export const SOCIAL_CAMERA_MOVES = ['auto', 'handheld', 'push_in', 'orbit', 'pan', 'tracking', 'static'] as const;
export type SocialCameraMove = (typeof SOCIAL_CAMERA_MOVES)[number];

export const SOCIAL_MUSIC = [
  'upbeat',
  'calm',
  'cinematic',
  'traditional',
  'jazz',
  'lofi',
  'acoustic',
  'electronic',
  'festive',
  'ambient',
  'none',
] as const;
export type SocialMusic = (typeof SOCIAL_MUSIC)[number];

/**
 * Video farklılaştırıcıları (yalnızca sosyal medya sihirbazı). Varsayılanlar bugünkü davranıştır:
 * gerçek çekim, otomatik kurgu (amaca göre senaryo + trend kancası), otomatik oyuncu, ağır çekim yok.
 */
/** Animasyon türü: gerçek çekim ya da stilize animasyon (stop-motion, kil, 2D çizim, 3D). */
export const SOCIAL_ANIMATIONS = ['real', 'stop_motion', 'claymation', 'illustrated_2d', 'animated_3d'] as const;
export type SocialAnimation = (typeof SOCIAL_ANIMATIONS)[number];

/** Kurgu tipi: tek akış, hızlı kesmeler ya da kanca kütüphanesinden (shared/hooks.ts) hazır bir yapı. */
export const SOCIAL_EDITS = ['auto', 'one_take', 'fast_cuts', 'asmr_macro', 'pov_entry', 'first_bite', 'ingredients_to_plate'] as const;
export type SocialEdit = (typeof SOCIAL_EDITS)[number];

/** Videoda kim görünür. */
export const SOCIAL_CASTS = ['auto', 'food_only', 'hands', 'people'] as const;
export type SocialCast = (typeof SOCIAL_CASTS)[number];

/**
 * Videonun sonundaki bitiş kartı: feast'teki restoran adı (varsayılan), sahibin yazdığı metin, yüklenen logo ya da hiçbiri.
 * Restoranın feast'teki adı markanın kullandığı ad olmayabilir; sahibi seçebilsin diye.
 */
export const SOCIAL_END_CARDS = ['restaurant_name', 'custom', 'logo', 'none'] as const;
export type SocialEndCard = (typeof SOCIAL_END_CARDS)[number];
export const SOCIAL_END_CARD_TEXT_MAX = 40;

/** Reklam videosunda yayın yerine göre oran (Reels/Story dikey, akış kare, YouTube yatay). */
export const SOCIAL_AD_RATIOS = ['9:16', '1:1', '16:9'] as const;
export type SocialAdRatio = (typeof SOCIAL_AD_RATIOS)[number];

export const SOCIAL_HEADLINE_MAX = 80;
export const SOCIAL_HIGHLIGHT_MAX = 160;
export const SOCIAL_EXTRA_MAX = 400;

export function isSocialVideoFormat(format: SocialFormat): boolean {
  return format === 'instagram_reels' || format === 'ad_video';
}

/** İçerik türünün en-boy oranı; video formatlarında kapak görseli de aynı oranda üretilir. */
export function socialAspectRatio(format: SocialFormat, adRatio?: SocialAdRatio): AspectRatio {
  switch (format) {
    case 'instagram_post':
      return '4:5';
    case 'instagram_story':
    case 'instagram_reels':
      return '9:16';
    case 'ad_video':
      return adRatio ?? '9:16';
  }
}
