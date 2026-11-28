import {
  BRANDING_ITEMS,
  BRANDING_MAX_COLORS,
  HEX_COLOR,
  RESTAURANT_LOGO_REF_ID,
  brandingAspectRatio,
  defaultBrandingAnswers,
  type BrandingColorPreference,
  type BrandingItem,
  type BrandingLogoPlacement,
  type BrandingOutput,
  type BrandingPattern,
  type BrandingReferenceRole,
  type BrandingStyle,
} from '../../../shared/branding';
import { MAX_REFERENCES, type BrandingBriefInput } from '../../../shared/schemas';
import type { GenerationDTO, ProjectDetailDTO } from '../../../shared/types';

/**
 * Marka kimliği sihirbazının durumu. Kullanıcı prompt yazmaz: seçimler sunucuda hazır İngilizce
 * şablonlarla birleştirilir. "Her ikisi" seçildiğinde önce konsept üretilir; konsept hazır olunca
 * sonuç adımı aynı tasarımı ürüne uygulayan mockup'ı başlatır. Durum sessionStorage'da tutulur.
 */
export const BRANDING_WIZARD_STEPS = ['item', 'style', 'brand', 'customize', 'output', 'result'] as const;
export type BrandingWizardStep = (typeof BRANDING_WIZARD_STEPS)[number];

export const MAX_BRANDING_REFERENCES = MAX_REFERENCES;

/** Referans görsel: yüklenen dosya ya da feast profilindeki logo. */
export interface BrandingReferenceItem {
  role: BrandingReferenceRole;
  type: 'asset' | 'restaurant_logo';
  id: string;
  url: string | null;
  name: string;
}

export interface BrandingWizardState {
  step: BrandingWizardStep;
  item: BrandingItem | null;
  otherItem: string;
  style: BrandingStyle | null;
  brandName: string;
  colors: string[];
  slogan: string;
  references: BrandingReferenceItem[];
  answers: Record<string, string>;
  colorPreference: BrandingColorPreference;
  texts: string;
  logoPlacement: BrandingLogoPlacement;
  pattern: BrandingPattern;
  redesignLogo: boolean;
  extra: string;
  output: BrandingOutput | null;
  conceptGenerationId: string | null;
  mockupGenerationId: string | null;
  /** Mockup'ın üretildiği konsept; aynı konseptten ikinci kez otomatik mockup başlatılmasın diye tutulur */
  mockupFromConceptId: string | null;
}

/** Restoran profilindeki marka bilgileri (ad, feast logosu, menü teması renkleri) önden doldurulur. */
export function createBrandingWizardState(project: ProjectDetailDTO): BrandingWizardState {
  const { name, logoUrl, menuTheme } = project.restaurant;
  const colors = [menuTheme.primaryColor, menuTheme.secondaryColor].filter((c): c is string => Boolean(c && HEX_COLOR.test(c)));
  return {
    step: 'item',
    item: null,
    otherItem: '',
    style: null,
    brandName: name,
    colors: colors.slice(0, BRANDING_MAX_COLORS),
    slogan: '',
    references: logoUrl ? [feastLogoReference(logoUrl)] : [],
    answers: {},
    colorPreference: 'brand_colors',
    texts: '',
    logoPlacement: 'place_center',
    pattern: 'pattern_none',
    redesignLogo: false,
    extra: '',
    output: null,
    conceptGenerationId: null,
    mockupGenerationId: null,
    mockupFromConceptId: null,
  };
}

export function feastLogoReference(url: string): BrandingReferenceItem {
  return { role: 'logo', type: 'restaurant_logo', id: RESTAURANT_LOGO_REF_ID, url, name: 'feast logo' };
}

const storageKey = (projectId: string) => `fl_branding_wizard_${projectId}`;

export function loadBrandingWizardState(projectId: string, project: ProjectDetailDTO): BrandingWizardState | null {
  try {
    const raw = sessionStorage.getItem(storageKey(projectId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BrandingWizardState>;
    if (!parsed.step || !BRANDING_WIZARD_STEPS.includes(parsed.step)) return null;
    if (parsed.item && !BRANDING_ITEMS.includes(parsed.item)) return null;
    return { ...createBrandingWizardState(project), ...parsed };
  } catch {
    return null;
  }
}

export function saveBrandingWizardState(projectId: string, state: BrandingWizardState): void {
  try {
    sessionStorage.setItem(storageKey(projectId), JSON.stringify(state));
  } catch {
    // Gizli pencere vb. — sihirbaz yine çalışır, yalnızca yenilemede baştan başlar.
  }
}

export function clearBrandingWizardState(projectId: string): void {
  try {
    sessionStorage.removeItem(storageKey(projectId));
  } catch {
    // yoksay
  }
}

/** Ürün değişince ürüne özel sorular varsayılan cevaplarla yeniden başlar. */
export function selectItem(item: BrandingItem): Partial<BrandingWizardState> {
  return { item, answers: defaultBrandingAnswers(item) };
}

export const hasLogoReference = (state: Pick<BrandingWizardState, 'references'>) => state.references.some((ref) => ref.role === 'logo');

export function canContinue(state: BrandingWizardState): boolean {
  switch (state.step) {
    case 'item':
      return state.item !== null && (state.item !== 'other' || state.otherItem.trim().length > 0);
    case 'style':
      return state.style !== null;
    case 'brand':
      return state.brandName.trim().length > 0;
    case 'customize':
      return true;
    case 'output':
      return state.output !== null;
    default:
      return true;
  }
}

/** Sunucuya giden seçimler (src/shared/schemas.ts → brandingBriefSchema). */
export function brandingBrief(state: BrandingWizardState): BrandingBriefInput {
  if (!state.item || !state.style || !state.output) throw new Error('Branding wizard is incomplete');
  const text = (value: string) => value.trim() || undefined;
  const isLogo = state.item === 'logo';
  return {
    item: state.item,
    otherItem: state.item === 'other' ? text(state.otherItem) : undefined,
    style: state.style,
    brandName: state.brandName.trim(),
    colors: state.colors.filter((c) => HEX_COLOR.test(c)),
    slogan: text(state.slogan),
    references: state.references.slice(0, MAX_BRANDING_REFERENCES).map(({ role, type, id }) => ({ role, type, id })),
    answers: { ...defaultBrandingAnswers(state.item), ...pickKnown(state.answers, defaultBrandingAnswers(state.item)) },
    colorPreference: state.colorPreference,
    texts: isLogo ? undefined : text(state.texts),
    logoPlacement: state.logoPlacement,
    pattern: state.pattern,
    redesignLogo: isLogo && hasLogoReference(state) ? state.redesignLogo : false,
    extra: text(state.extra),
    output: state.output,
  };
}

/** Eski üründen kalmış cevaplar sunucuda reddedilir; yalnızca seçili ürünün soruları gönderilir. */
function pickKnown(answers: Record<string, string>, known: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(answers).filter(([question]) => question in known));
}

/** Önizleme kutusunun Tailwind oranı (ürüne göre). */
export function aspectClass(item: BrandingItem | null): string {
  switch (item ? brandingAspectRatio(item) : '1:1') {
    case '3:4':
      return 'aspect-[3/4]';
    case '4:5':
      return 'aspect-[4/5]';
    case '16:9':
      return 'aspect-video';
    default:
      return 'aspect-square';
  }
}

/** Bu oturumda istenen konsept ve mockup'ın güncel durumu. */
export function brandingResult(state: BrandingWizardState, generations: GenerationDTO[]) {
  return {
    concept: generations.find((g) => g.id === state.conceptGenerationId) ?? null,
    mockup: generations.find((g) => g.id === state.mockupGenerationId) ?? null,
  };
}
