import type { CampaignIntent, GenerationRequest, SocialBrief, VideoOptions } from '../../shared/schemas';
import type { SocialEdit, SocialGoal, SocialMusic, SocialStyle } from '../../shared/social';
import type { Campaign } from '../db/schema';

/**
 * Kampanya videosu, sosyal medya sihirbazının video hattından (Beste'nin: stil, müzik, kurgu, oyuncu, Gemini dinamik
 * planı, videoya basılan Türkçe kanca ve bitiş kartı) geçer; brief kampanyadan kurulur. Video kampanyaya bağlıdır ve
 * yalnızca indirilir (feast kampanyasına yalnızca görsel gider).
 *
 * Kampanya türü sosyal hattın seçimlerini belirler; hepsi Beste'nin listelerinden (shared/social.ts).
 */
interface IntentVideo {
  goal: SocialGoal;
  style: SocialStyle;
  music: SocialMusic;
  edit: SocialEdit;
}

const INTENT_VIDEO: Record<CampaignIntent | 'custom', IntentVideo> = {
  weekend: { goal: 'product_promo', style: 'fresh', music: 'upbeat', edit: 'auto' },
  newDish: { goal: 'new_product', style: 'cinematic', music: 'cinematic', edit: 'first_bite' },
  happyHour: { goal: 'restaurant_promo', style: 'pop', music: 'electronic', edit: 'fast_cuts' },
  lunch: { goal: 'product_promo', style: 'fresh', music: 'lofi', edit: 'one_take' },
  special: { goal: 'special_day', style: 'premium', music: 'festive', edit: 'auto' },
  custom: { goal: 'product_promo', style: 'cinematic', music: 'upbeat', edit: 'auto' },
};

export function campaignVideoBrief(
  campaign: Pick<Campaign, 'title' | 'description' | 'intent' | 'offer'>,
  request: Extract<GenerationRequest, { mode: 'normal' }>,
  video?: Pick<VideoOptions, 'durationSec' | 'withAudio'>,
): SocialBrief {
  const choice = INTENT_VIDEO[campaign.intent ?? 'custom'];
  const extra = [campaign.description, request.note].filter((text): text is string => Boolean(text?.trim())).join('. ');
  return {
    format: 'instagram_reels',
    goal: choice.goal,
    // Özel günün adı serbest metindir (başlık, açıklama, fırsat): Beste'nin "diğer" gün sahnesi kullanılır, gün metinden okunur.
    occasion: choice.goal === 'special_day' ? 'other' : undefined,
    style: choice.style,
    references: request.references
      .filter((ref) => ref.type === 'product')
      .map((ref) => ({ role: 'product' as const, type: 'product' as const, id: ref.id })),
    headline: campaign.title.slice(0, 80),
    highlight: campaign.offer?.slice(0, 160) || undefined,
    extra: extra ? extra.slice(0, 400) : undefined,
    video: {
      durationSec: video?.durationSec ?? 5,
      camera: 'auto',
      music: video?.withAudio === false ? 'none' : choice.music,
      animation: 'real',
      edit: choice.edit,
      cast: 'auto',
      slowMotion: false,
      // Kampanya videoları bitiş kartında restoran adını korur (sosyal medya sihirbazındaki seçim burada yok).
      endCard: 'restaurant_name',
    },
  };
}
