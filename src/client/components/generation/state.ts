import type { AspectRatio, GenerationRequestInput } from '../../../shared/schemas';
import type { ThemeId } from '../../../shared/themes';

/**
 * Form state'i iki modu ayrı tutar; böylece kullanıcı modlar arasında geçince
 * yazdığı prompt veya seçtiği tema kaybolmaz.
 */
export interface GenerationFormState {
  mode: 'normal' | 'advanced';
  normal: {
    themeId: ThemeId;
    note: string;
  };
  advanced: {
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
    normal: { themeId: 'restaurant', note: '' },
    advanced: {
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

export function toGenerationRequest(state: GenerationFormState): GenerationRequestInput {
  if (state.mode === 'normal') {
    return { mode: 'normal', themeId: state.normal.themeId, note: optionalText(state.normal.note) };
  }
  const a = state.advanced;
  return {
    mode: 'advanced',
    prompt: a.prompt.trim(),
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
