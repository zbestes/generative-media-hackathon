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
  normal: {
    themeId: ThemeId;
    note: string;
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
    normal: { themeId: 'restaurant', note: '' },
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

/**
 * @param allowedModelKeys seçili türde geçerli model anahtarları; seçim geçersizse
 *        (ör. kampanyada görsel→video geçişi) varsayılan modele düşülür.
 */
export function toGenerationRequest(state: GenerationFormState, allowedModelKeys?: string[]): GenerationRequestInput {
  const references = state.references.map((item) => item.ref);
  if (state.mode === 'normal') {
    return { mode: 'normal', themeId: state.normal.themeId, note: optionalText(state.normal.note), references };
  }
  const a = state.advanced;
  const modelKey = a.modelKey && (!allowedModelKeys || allowedModelKeys.includes(a.modelKey)) ? a.modelKey : undefined;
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
