import { FEAST_CAMPAIGN_DESCRIPTION_MAX, FEAST_CAMPAIGN_TITLE_MAX } from '../../../shared/feast';
import { MAX_REFERENCES, type GenerationRequestInput, type VideoOptionsInput } from '../../../shared/schemas';
import { THEME_IDS, type ThemeId } from '../../../shared/themes';
import type { CampaignDTO, GenerationDTO } from '../../../shared/types';

/**
 * Kampanya sihirbazının durumu. Menü sihirbazı gibi teknik ayar yoktur (normal mod, varsayılan modeller).
 * Seçilen yemekler üretime "ürün referansı" olarak gider: fotoğrafları görselde kullanılır.
 * Durum sessionStorage'da tutulur; sayfa yenilense de kaldığı adımdan devam eder.
 */
export const CAMPAIGN_WIZARD_STEPS = ['details', 'dishes', 'style', 'format', 'generate', 'review'] as const;
export type CampaignWizardStep = (typeof CAMPAIGN_WIZARD_STEPS)[number];

/** Hazır kampanya fikirleri: başlık ve açıklamayı tek tıkla doldurur (metinler i18n'de). */
export const CAMPAIGN_IDEAS = ['weekend', 'newDish', 'happyHour', 'lunch', 'special'] as const;
export type CampaignIdea = (typeof CAMPAIGN_IDEAS)[number];

/** Kampanyada öne çıkarılabilecek en fazla yemek (üretim isteğindeki referans sınırı). */
export const MAX_FEATURED_DISHES = MAX_REFERENCES;

export interface CampaignWizardState {
  step: CampaignWizardStep;
  idea: CampaignIdea | null;
  title: string;
  description: string;
  /** Görsele rozet olarak basılan somut fırsat (ör. 2 Adana alana ayran bizden) */
  offer: string;
  /** YYYY-MM-DD */
  startsAt: string;
  endsAt: string;
  productIds: string[];
  themeId: ThemeId;
  note: string;
  wantImage: boolean;
  wantVideo: boolean;
  durationSec: 5 | 10;
  withAudio: boolean;
  /** "Oluştur" adımında oluşturulan yerel kampanya; geri dönüp düzenlenirse güncellenir (kopya oluşmaz). */
  campaignId: string | null;
  /** Video üretimi başlatıldı mı (görsel istenmişse, görsel hazır olunca otomatik başlar). */
  videoStarted: boolean;
}

/** Yerel saate göre YYYY-MM-DD (toISOString UTC'ye çevirip günü kaydırabilir). */
function localDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export function createCampaignWizardState(): CampaignWizardState {
  return {
    step: 'details',
    idea: null,
    title: '',
    description: '',
    offer: '',
    // feast kampanyası tarih ister; acemi kullanıcı için bugünden başlayan bir hafta önden doldurulur.
    startsAt: localDate(0),
    endsAt: localDate(7),
    productIds: [],
    themeId: 'minimal-studio',
    note: '',
    wantImage: true,
    wantVideo: false,
    durationSec: 5,
    withAudio: true,
    campaignId: null,
    videoStarted: false,
  };
}

const storageKey = (projectId: string) => `fl_campaign_wizard_${projectId}`;

export function loadCampaignWizardState(projectId: string): CampaignWizardState | null {
  try {
    const raw = sessionStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CampaignWizardState>;
    if (!parsed.step || !CAMPAIGN_WIZARD_STEPS.includes(parsed.step)) return null;
    const fresh = createCampaignWizardState();
    const state = { ...fresh, ...parsed };
    // Kaldırılan tema (ör. eski "restaurant") kayıtlıysa varsayılana düşülür.
    return THEME_IDS.includes(state.themeId) ? state : { ...state, themeId: fresh.themeId };
  } catch {
    return null;
  }
}

export function saveCampaignWizardState(projectId: string, state: CampaignWizardState): void {
  try {
    sessionStorage.setItem(storageKey(projectId), JSON.stringify(state));
  } catch {
    // Gizli pencere vb. — sihirbaz yine çalışır, yalnızca yenilemede baştan başlar.
  }
}

export function clearCampaignWizardState(projectId: string): void {
  try {
    sessionStorage.removeItem(storageKey(projectId));
  } catch {
    // yoksay
  }
}

/** Ayrıntılar adımının hatası; feast POST /campaigns kurallarıyla aynı (başlık ≤80, açıklama ≤300, bitiş ≥ başlangıç). */
export function detailsError(state: CampaignWizardState): 'title' | 'dates' | 'endBeforeStart' | null {
  const title = state.title.trim();
  if (title.length < 2 || title.length > FEAST_CAMPAIGN_TITLE_MAX || state.description.length > FEAST_CAMPAIGN_DESCRIPTION_MAX) {
    return 'title';
  }
  if (!state.startsAt || !state.endsAt) return 'dates';
  if (state.endsAt < state.startsAt) return 'endBeforeStart';
  return null;
}

/** Sunucudaki createCampaignSchema.offer sınırı */
export const CAMPAIGN_OFFER_MAX = 60;

export function campaignBody(state: CampaignWizardState) {
  return {
    title: state.title.trim(),
    description: state.description.trim() || undefined,
    // Hazır fikir kampanyanın türüdür: art director sahneyi buna göre kurar.
    intent: state.idea ?? undefined,
    offer: state.offer.trim() || undefined,
    startsAt: state.startsAt,
    endsAt: state.endsAt,
  };
}

export function campaignRequest(state: CampaignWizardState): GenerationRequestInput {
  return {
    mode: 'normal',
    themeId: state.themeId,
    note: state.note.trim() || undefined,
    references: state.productIds.slice(0, MAX_FEATURED_DISHES).map((id) => ({ type: 'product' as const, id })),
  };
}

/**
 * Varsayılan video modelinin sihirbazı etkileyen özellikleri (sunucudaki katalogdan):
 *  - fromImage: model görsel ister → video, kampanya görseli hazır olunca ondan üretilir (image-to-video)
 *  - audio: model (veya sunucudaki ayrı ses modeli) ses üretebilir
 */
export interface VideoTraits {
  fromImage: boolean;
  audio: boolean;
}

export function videoOptions(state: CampaignWizardState, traits: VideoTraits): VideoOptionsInput {
  return { durationSec: state.durationSec, withAudio: state.withAudio && traits.audio };
}

const isPending = (gen: GenerationDTO) => gen.status === 'queued' || gen.status === 'running';

/** İnceleme adımı için kampanyanın görsel ve video durumu. */
export function campaignReview(campaign: CampaignDTO | undefined) {
  const gens = campaign?.generations ?? [];
  const images = gens.filter((g) => g.kind === 'campaign_image');
  const videos = gens.filter((g) => g.kind === 'campaign_video');
  const completedImages = images.filter((g) => g.status === 'completed');
  const completedVideos = videos.filter((g) => g.status === 'completed');
  return {
    completedImages,
    /** En son istenen görsel hazır mı: otomatik video zinciri eski bir görselden başlamasın diye buna bakar. */
    latestImageReady: images[0]?.status === 'completed',
    chosenImage: completedImages.find((g) => g.id === campaign?.selectedImageGenerationId) ?? completedImages[0] ?? null,
    pendingImage: images.find(isPending) ?? null,
    failedImage: !images.some(isPending) && images[0]?.status === 'failed' ? images[0] : null,
    latestVideo: completedVideos[0] ?? null,
    pendingVideo: videos.find(isPending) ?? null,
    failedVideo: !videos.some(isPending) && videos[0]?.status === 'failed' ? videos[0] : null,
  };
}
