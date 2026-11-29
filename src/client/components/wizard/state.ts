import { MAX_VENUE_IMAGES, type GenerationRequestInput } from '../../../shared/schemas';
import { THEME_IDS, type ThemeId } from '../../../shared/themes';
import type { GenerationDTO, ProductDTO } from '../../../shared/types';

/**
 * Menü fotoğrafı sihirbazının durumu. Teknik ayar yoktur: sihirbaz her zaman "normal mod" ve
 * türün varsayılan modeliyle üretir. Durum sessionStorage'da tutulur; sayfa yenilense de
 * kullanıcı kaldığı adımdan devam eder (sekme kapanınca sıfırlanır).
 */
export const WIZARD_STEPS = ['products', 'photos', 'style', 'generate', 'review'] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

/** Sihirbazdaki restoran görseli/logo: yüklenen dosya ya da İçerik merkezinden bırakılan üretim. */
export interface WizardImage {
  assetId: string;
  /** Yoksa yüklenen dosyadır (eski oturum kayıtları da böyle); 'generation' ise assetId üretimin id'sidir */
  type?: 'asset' | 'generation';
  url: string | null;
  name: string;
}

export interface WizardState {
  step: WizardStep;
  productIds: string[];
  themeId: ThemeId;
  /** Yüklenen restoran (salon) fotoğrafları: varsa sahneyi onlar kurar, tema ışık ve rengi etkiler */
  venue: WizardImage[];
  /** Restoran logosu: yalnızca tabak kenarı, bardak, peçete gibi doğal bir yer varsa kullanılır */
  logo: WizardImage | null;
  /** Üretim başlatıldığı an (ISO). İnceleme adımında yalnızca bu andan sonraki denemeler gösterilir. */
  startedAt: string | null;
}

export const initialWizardState: WizardState = {
  step: 'products',
  productIds: [],
  themeId: 'minimal-studio',
  venue: [],
  logo: null,
  startedAt: null,
};

const storageKey = (projectId: string) => `fl_wizard_${projectId}`;

export function loadWizardState(projectId: string): WizardState | null {
  try {
    const raw = sessionStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<WizardState>;
    if (!parsed.step || !WIZARD_STEPS.includes(parsed.step)) return null;
    const state = { ...initialWizardState, ...parsed };
    // Eski kayıtlarda bu alanlar yoktur ya da bozuk olabilir.
    if (!Array.isArray(state.venue)) state.venue = [];
    state.venue = state.venue.slice(0, MAX_VENUE_IMAGES);
    if (!state.logo || typeof state.logo.assetId !== 'string') state.logo = null;
    // Kaldırılan tema (ör. eski "restaurant") kayıtlıysa varsayılana düşülür.
    return THEME_IDS.includes(state.themeId) ? state : { ...state, themeId: initialWizardState.themeId };
  } catch {
    return null;
  }
}

export function saveWizardState(projectId: string, state: WizardState): void {
  try {
    sessionStorage.setItem(storageKey(projectId), JSON.stringify(state));
  } catch {
    // Gizli pencere vb. — sihirbaz yine çalışır, yalnızca yenilemede baştan başlar.
  }
}

export function clearWizardState(projectId: string): void {
  try {
    sessionStorage.removeItem(storageKey(projectId));
  } catch {
    // yoksay
  }
}

export function wizardRequest(state: WizardState): GenerationRequestInput {
  return {
    mode: 'normal',
    themeId: state.themeId,
    venueImages: state.venue.map((image) => ({ type: image.type ?? 'asset', id: image.assetId })),
    logo: state.logo ? { type: state.logo.type ?? 'asset', id: state.logo.assetId } : undefined,
  };
}

/** Üretimde kullanılacak fotoğraf: yüklenen kaynak > feast menü fotoğrafı (sunucudaki öncelikle aynı). */
export function productPhoto(product: ProductDTO): { url: string; from: 'upload' | 'menu' } | null {
  if (product.sourceImageUrl) return { url: product.sourceImageUrl, from: 'upload' };
  if (product.feastImageUrl) return { url: product.feastImageUrl, from: 'menu' };
  return null;
}

/** Sihirbaz başladıktan sonra bu ürün için yapılan denemeler (en yeniden eskiye). */
export function wizardAttempts(product: ProductDTO, startedAt: string | null): GenerationDTO[] {
  if (!startedAt) return [];
  return product.generations.filter((gen) => gen.createdAt >= startedAt);
}

/** İnceleme adımında bir ürünün özeti. */
export function reviewInfo(product: ProductDTO, startedAt: string | null) {
  const attempts = wizardAttempts(product, startedAt);
  const completed = attempts.filter((gen) => gen.status === 'completed');
  const pending = attempts.find((gen) => gen.status === 'queued' || gen.status === 'running') ?? null;
  // Tamamlanan son üretim sunucuda otomatik seçilir; kullanıcı denemeler arasından başka birini de seçebilir.
  const chosen = completed.find((gen) => gen.id === product.selectedGenerationId) ?? completed[0] ?? null;
  const failed = !pending && attempts[0]?.status === 'failed' ? attempts[0] : null;
  const onMenu = Boolean(chosen && product.publishedGenerationId === chosen.id);
  return { attempts, completed, pending, chosen, failed, onMenu };
}
