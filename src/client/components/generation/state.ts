import { MAX_REFERENCES, type AspectRatio, type GenerationRequestInput } from '../../../shared/schemas';
import type { ThemeId } from '../../../shared/themes';
import type { LibraryItem } from '../../lib/library';

/**
 * Form state'i iki modu ayrı tutar; böylece kullanıcı modlar arasında geçince
 * yazdığı prompt veya seçtiği tema kaybolmaz. Referanslar iki modda ortaktır.
 */
export interface GenerationFormState {
  mode: 'normal' | 'advanced';
  /** İçerik panelinden eklenen öğeler; sıra, prompt'taki @1, @2... ile eşleşir */
  references: LibraryItem[];
  /** Menü stüdyosu: restoranın kendi fotoğrafları (yalnızca ambiyans) */
  venue: LibraryItem[];
  /** Menü stüdyosu: restoran logosu (yalnızca doğal bir yer varsa kullanılır) */
  logo: LibraryItem | null;
  normal: {
    themeId: ThemeId;
    note: string;
    /** Menü stüdyosunda seçilir (toGenerationRequest'e normalOptions verilince gönderilir) */
    aspectRatio: AspectRatio;
    /** '' → türün varsayılan modeli */
    modelKey: string;
  };
  advanced: {
    /** '' → türün varsayılan modeli */
    modelKey: string;
    prompt: string;
    themeId: ThemeId | '';
    negativePrompt: string;
    aspectRatio: AspectRatio;
    seed: string;
    guidanceScale: string;
    strength: string;
    useSourceImage: boolean;
  };
}

export function createGenerationState(defaults: { aspectRatio?: AspectRatio; prompt?: string } = {}): GenerationFormState {
  return {
    mode: 'normal',
    references: [],
    venue: [],
    logo: null,
    normal: { themeId: 'minimal-studio', note: '', aspectRatio: defaults.aspectRatio ?? '1:1', modelKey: '' },
    advanced: {
      modelKey: '',
      prompt: defaults.prompt ?? '',
      themeId: '',
      negativePrompt: '',
      aspectRatio: defaults.aspectRatio ?? '1:1',
      seed: '',
      guidanceScale: '',
      strength: '',
      useSourceImage: true,
    },
  };
}

const optionalNumber = (value: string): number | undefined => {
  if (!value.trim()) return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
};

const optionalText = (value: string): string | undefined => value.trim() || undefined;

/** Restoran görseli / logo yalnızca yüklenen dosya veya üretilmiş görsel olabilir (menü ürünü değil). */
const restaurantImageRef = (item: LibraryItem) =>
  item.ref.type === 'product' ? [] : [{ type: item.ref.type, id: item.ref.id }];

/** Restoran görseli / logo alanına bırakılabilir mi: görsel olan dosya veya üretim. */
export const isRestaurantImage = (item: LibraryItem) => item.kind === 'image' && item.ref.type !== 'product';

const allowedModel = (key: string, allowed?: string[]) => (key && (!allowed || allowed.includes(key)) ? key : undefined);

/**
 * @param allowedModelKeys seçili türde geçerli model anahtarları; seçim geçersizse
 *        (ör. kampanyada görsel→video geçişi) varsayılan modele düşülür.
 * @param options.normalOptions menü stüdyosu: normal modda model, en-boy oranı, restoran görselleri ve logo
 *        gönderilir; not ve genel referanslar gönderilmez.
 * @param options.restaurantImages seçili model birden çok görsel alıyorsa restoran görselleri ve logo gönderilir.
 */
export function toGenerationRequest(
  state: GenerationFormState,
  allowedModelKeys?: string[],
  options: { normalOptions?: boolean; restaurantImages?: boolean } = {},
): GenerationRequestInput {
  const references = state.references.map((item) => item.ref);
  if (options.normalOptions) {
    const n = state.normal;
    const images = options.restaurantImages ?? true;
    return {
      mode: 'normal',
      themeId: n.themeId,
      references: [],
      aspectRatio: n.aspectRatio,
      modelKey: allowedModel(n.modelKey, allowedModelKeys),
      venueImages: images ? state.venue.flatMap((item) => restaurantImageRef(item)) : [],
      logo: images && state.logo ? restaurantImageRef(state.logo)[0] : undefined,
    };
  }
  if (state.mode === 'normal') {
    return { mode: 'normal', themeId: state.normal.themeId, note: optionalText(state.normal.note), references };
  }
  const a = state.advanced;
  const modelKey = allowedModel(a.modelKey, allowedModelKeys);
  return {
    mode: 'advanced',
    prompt: a.prompt.trim(),
    references,
    modelKey,
    themeId: a.themeId || undefined,
    negativePrompt: optionalText(a.negativePrompt),
    aspectRatio: a.aspectRatio,
    seed: optionalNumber(a.seed),
    guidanceScale: optionalNumber(a.guidanceScale),
    strength: optionalNumber(a.strength),
    useSourceImage: a.useSourceImage,
  };
}

export function isGenerationStateValid(state: GenerationFormState): boolean {
  return state.mode === 'normal' || state.advanced.prompt.trim().length >= 3;
}

// ---------------------------------------------------------------------------
// Referanslar
// ---------------------------------------------------------------------------

export type ReferenceAddResult = 'added' | 'duplicate' | 'limit';

/** Metne, gerekirse boşluklarla ayırarak bir işaret ekler. */
function insertToken(text: string, token: string, at?: number): string {
  const pos = at === undefined ? text.length : Math.max(0, Math.min(at, text.length));
  const before = text.slice(0, pos);
  const after = text.slice(pos);
  const lead = before && !/\s$/.test(before) ? ' ' : '';
  const trail = after ? (/^\s/.test(after) ? '' : ' ') : ' ';
  return `${before}${lead}${token}${trail}${after}`;
}

/**
 * Referans ekler. Gelişmiş modda prompt'a @N işareti de eklenir:
 * `insertAt` verilirse (prompt'a bırakma) imleç konumuna, yoksa sona.
 * Zaten ekli bir öğe prompt'a bırakılırsa yalnızca mevcut işareti tekrar yazar.
 */
export function addReference(
  state: GenerationFormState,
  item: LibraryItem,
  insertAt?: number,
): { state: GenerationFormState; result: ReferenceAddResult } {
  const existing = state.references.findIndex((ref) => ref.key === item.key);
  const intoPrompt = state.mode === 'advanced';

  if (existing >= 0) {
    if (intoPrompt && insertAt !== undefined) {
      const prompt = insertToken(state.advanced.prompt, `@${existing + 1}`, insertAt);
      return { state: { ...state, advanced: { ...state.advanced, prompt } }, result: 'added' };
    }
    return { state, result: 'duplicate' };
  }
  if (state.references.length >= MAX_REFERENCES) return { state, result: 'limit' };

  const references = [...state.references, item];
  const advanced = intoPrompt
    ? { ...state.advanced, prompt: insertToken(state.advanced.prompt, `@${references.length}`, insertAt) }
    : state.advanced;
  return { state: { ...state, references, advanced }, result: 'added' };
}

/** Referansı kaldırır; prompt'taki işaretini siler ve sonraki işaretlerin numarasını bir azaltır. */
export function removeReference(state: GenerationFormState, index: number): GenerationFormState {
  const removed = index + 1;
  const prompt = state.advanced.prompt
    .replace(/@(\d+)/g, (match, num: string) => {
      const n = Number(num);
      if (n === removed) return '';
      return n > removed ? `@${n - 1}` : match;
    })
    .replace(/[ \t]{2,}/g, ' ');
  return {
    ...state,
    references: state.references.filter((_, i) => i !== index),
    advanced: { ...state.advanced, prompt },
  };
}
