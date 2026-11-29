import { MAX_REFERENCES, type SocialBriefInput } from '../../../shared/schemas';
import {
  SOCIAL_FORMATS,
  isSocialVideoFormat,
  socialAspectRatio,
  type SocialAdRatio,
  type SocialAnimation,
  type SocialCameraMove,
  type SocialCast,
  type SocialEdit,
  type SocialEndCard,
  type SocialFormat,
  type SocialGoal,
  type SocialMusic,
  type SocialOccasion,
  type SocialReferenceRole,
  type SocialStyle,
} from '../../../shared/social';
import type { GenerationDTO } from '../../../shared/types';

/**
 * Sosyal medya sihirbazının durumu. Kullanıcı prompt yazmaz: seçimler sunucuda hazır İngilizce
 * şablonlarla birleştirilir. Video formatlarında önce kapak görseli üretilir, kapak hazır olunca video
 * ondan canlandırılır (sonuç adımı zinciri başlatır). Durum sessionStorage'da tutulur.
 */
export const SOCIAL_WIZARD_STEPS = ['format', 'goal', 'style', 'references', 'details', 'result'] as const;
export type SocialWizardStep = (typeof SOCIAL_WIZARD_STEPS)[number];

export const MAX_SOCIAL_REFERENCES = MAX_REFERENCES;

/** Sihirbaza eklenen referans görsel: yüklenen dosya (asset) ya da menüden seçilen yemek (product). */
export interface SocialReferenceItem {
  role: SocialReferenceRole;
  /** generation: İçerik merkezinden sürüklenen önceki bir üretim */
  type: 'asset' | 'product' | 'generation';
  id: string;
  url: string | null;
  name: string;
}

export interface SocialWizardState {
  step: SocialWizardStep;
  format: SocialFormat | null;
  goal: SocialGoal | null;
  /** Yalnızca "özel gün paylaşımı"nda sorulur */
  occasion: SocialOccasion | null;
  style: SocialStyle | null;
  adRatio: SocialAdRatio;
  references: SocialReferenceItem[];
  headline: string;
  highlight: string;
  extra: string;
  durationSec: 5 | 10;
  camera: SocialCameraMove;
  music: SocialMusic;
  animation: SocialAnimation;
  edit: SocialEdit;
  cast: SocialCast;
  slowMotion: boolean;
  endCard: SocialEndCard;
  endCardText: string;
  /** Son istenen görsel (post/story) ya da video formatının kapak karesi */
  imageGenerationId: string | null;
  /** Son istenen video */
  videoGenerationId: string | null;
  /** Videonun üretildiği kapak; aynı kapaktan ikinci kez otomatik video başlatılmasın diye tutulur */
  videoFromImageId: string | null;
  /** Animasyonlu videonun stil karesi (yazısız); video ondan üretilir */
  keyframeGenerationId: string | null;
  /** Videonun üretildiği stil karesi; aynı kareden ikinci kez otomatik video başlatılmasın diye */
  videoFromKeyframeId: string | null;
}

export function createSocialWizardState(): SocialWizardState {
  return {
    step: 'format',
    format: null,
    goal: null,
    occasion: null,
    style: null,
    adRatio: '9:16',
    references: [],
    headline: '',
    highlight: '',
    extra: '',
    durationSec: 5,
    camera: 'auto',
    music: 'upbeat',
    animation: 'real',
    edit: 'auto',
    cast: 'auto',
    slowMotion: false,
    endCard: 'restaurant_name',
    endCardText: '',
    imageGenerationId: null,
    videoGenerationId: null,
    videoFromImageId: null,
    keyframeGenerationId: null,
    videoFromKeyframeId: null,
  };
}

const storageKey = (projectId: string) => `fl_social_wizard_${projectId}`;

export function loadSocialWizardState(projectId: string): SocialWizardState | null {
  try {
    const raw = sessionStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SocialWizardState>;
    if (!parsed.step || !SOCIAL_WIZARD_STEPS.includes(parsed.step)) return null;
    if (parsed.format && !SOCIAL_FORMATS.includes(parsed.format)) return null;
    return { ...createSocialWizardState(), ...parsed };
  } catch {
    return null;
  }
}

export function saveSocialWizardState(projectId: string, state: SocialWizardState): void {
  try {
    sessionStorage.setItem(storageKey(projectId), JSON.stringify(state));
  } catch {
    // Gizli pencere vb. — sihirbaz yine çalışır, yalnızca yenilemede baştan başlar.
  }
}

export function clearSocialWizardState(projectId: string): void {
  try {
    sessionStorage.removeItem(storageKey(projectId));
  } catch {
    // yoksay
  }
}

export const isVideoFormat = (state: Pick<SocialWizardState, 'format'>) => (state.format ? isSocialVideoFormat(state.format) : false);

/** Önizleme kutusunun Tailwind oranı (seçilen formata göre). */
export function aspectClass(state: Pick<SocialWizardState, 'format' | 'adRatio'>): string {
  if (!state.format) return 'aspect-[4/5]';
  switch (socialAspectRatio(state.format, state.adRatio)) {
    case '9:16':
      return 'aspect-[9/16]';
    case '16:9':
      return 'aspect-video';
    case '1:1':
      return 'aspect-square';
    default:
      return 'aspect-[4/5]';
  }
}

/** Her adımda "Devam" butonunun açık olup olmadığı. */
export function canContinue(state: SocialWizardState): boolean {
  switch (state.step) {
    case 'format':
      return state.format !== null;
    case 'goal':
      return state.goal !== null && (state.goal !== 'special_day' || state.occasion !== null);
    case 'style':
      return state.style !== null;
    default:
      return state.format !== null && state.goal !== null && state.style !== null;
  }
}

/** Sunucuya giden seçimler (src/shared/schemas.ts → socialBriefSchema). */
export function socialBrief(state: SocialWizardState): SocialBriefInput {
  if (!state.format || !state.goal || !state.style) throw new Error('Social wizard is incomplete');
  const video = isSocialVideoFormat(state.format);
  const text = (value: string) => value.trim() || undefined;
  return {
    format: state.format,
    goal: state.goal,
    occasion: state.goal === 'special_day' ? (state.occasion ?? undefined) : undefined,
    style: state.style,
    adRatio: state.format === 'ad_video' ? state.adRatio : undefined,
    references: state.references.slice(0, MAX_SOCIAL_REFERENCES).map(({ role, type, id }) => ({ role, type, id })),
    headline: text(state.headline),
    highlight: text(state.highlight),
    extra: text(state.extra),
    video: video
      ? {
          durationSec: state.durationSec,
          camera: state.camera,
          music: state.music,
          animation: state.animation,
          edit: state.edit,
          cast: state.cast,
          slowMotion: state.slowMotion,
          endCard: state.endCard,
          endCardText: state.endCard === 'custom' ? state.endCardText.trim() || undefined : undefined,
        }
      : undefined,
  };
}

/**
 * Varsayılan sosyal video modelinin sihirbazı etkileyen özellikleri (sunucudaki katalogdan):
 *  - fromImage: model görsel ister → video, kapak görseli hazır olunca ondan üretilir
 *  - audio: model (veya sunucudaki ayrı ses modeli) ses üretebilir
 */
export interface SocialVideoTraits {
  fromImage: boolean;
  audio: boolean;
}

/** Bu oturumda istenen görsel ve videonun güncel durumu. */
export function socialResult(state: SocialWizardState, generations: GenerationDTO[]) {
  const image = generations.find((g) => g.id === state.imageGenerationId) ?? null;
  const video = generations.find((g) => g.id === state.videoGenerationId) ?? null;
  const keyframe = generations.find((g) => g.id === state.keyframeGenerationId) ?? null;
  return { image, video, keyframe };
}
