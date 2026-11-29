/**
 * Varsayılan fal modellerinin belgelenmiş girdi sözleşmesi ve fiyatı (2026-11-28, canlı çağrı yapılmadan
 * belgelerden derlendi). Kaynaklar:
 *  - Şemalar: https://fal.ai/api/openapi/queue/openapi.json?endpoint_id=<id>
 *  - Fiyatlar: https://fal.ai/models/<id>/llms.txt "Pricing" bölümü ve https://api.fal.ai/v1/models/pricing
 * Bir modelin şeması değişirse bu dosya güncellenir; sözleşme evali (contract-evals.ts) catalog'un buildInput
 * çıktısını bu kurallara göre denetler.
 */
export interface ModelContract {
  endpointId: string;
  required: readonly string[];
  enums?: Readonly<Record<string, readonly (string | number)[]>>;
  ranges?: Readonly<Record<string, readonly [number, number]>>;
  maxItems?: Readonly<Record<string, number>>;
  maxPromptLength?: number;
  /** Şemanın ifade edemediği belgelenmiş kurallar; hata metni döner, uygunsa null */
  custom?: (input: Record<string, unknown>) => string | null;
}

const SEEDREAM_PIXELS: readonly [number, number] = [921_600, 4_624_220];

/** Seedream 5.0 Pro: "Total pixels must be between 921600 and 4624220, with aspect ratio between 1/16 and 16". */
function seedreamSize(input: Record<string, unknown>): string | null {
  const size = input.image_size as { width?: number; height?: number } | string | undefined;
  if (size === undefined || typeof size === 'string') return null;
  const pixels = (size.width ?? 0) * (size.height ?? 0);
  if (pixels < SEEDREAM_PIXELS[0] || pixels > SEEDREAM_PIXELS[1]) return `image_size ${size.width}x${size.height} = ${pixels} px is outside 921600-4624220`;
  return null;
}

/**
 * GPT Image image_size: hazır ad ya da {width, height}. Açık boyut kuralı (openai/gpt-image-2.6/sunburst belgesi):
 * "both dimensions as multiples of 16, max edge 3840px, aspect ratio <= 3:1, total pixels between 655,360 and 8,294,400".
 */
function gptSize(input: Record<string, unknown>): string | null {
  const size = input.image_size as { width: number; height: number } | string | undefined;
  if (size === undefined) return null;
  if (typeof size === 'string') return GPT_IMAGE_SIZES.includes(size) ? null : `image_size=${size} not in [${GPT_IMAGE_SIZES.join(', ')}]`;
  const { width, height } = size;
  const pixels = width * height;
  if (width % 16 !== 0 || height % 16 !== 0) return `image_size ${width}x${height} is not a multiple of 16`;
  if (Math.max(width, height) > 3840) return `image_size ${width}x${height} has an edge over 3840`;
  if (Math.max(width, height) / Math.min(width, height) > 3) return `image_size ${width}x${height} is wider than 3:1`;
  if (pixels < 655_360 || pixels > 8_294_400) return `image_size ${width}x${height} = ${pixels} px is outside 655360-8294400`;
  return null;
}

const GPT_IMAGE_SIZES = ['square_hd', 'square', 'portrait_4_3', 'portrait_16_9', 'landscape_4_3', 'landscape_16_9', 'auto'];
const GPT_QUALITY = ['auto', 'low', 'medium', 'high', 'xhigh', 'max'];
const H3_RATIOS = ['adaptive', '21:9', '16:9', '4:3', '1:1', '3:4', '9:16'];
const H3_RESOLUTIONS = ['480P', '768P', '1080P'];
const NANO_RATIOS = ['auto', '21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16', '4:1', '1:4', '8:1', '1:8'];
const KLING_DURATIONS = ['3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15'];

export const MODEL_CONTRACTS: readonly ModelContract[] = [
  {
    endpointId: 'bytedance/seedream/v5/pro/edit',
    required: ['prompt', 'image_urls'],
    enums: { output_format: ['jpeg', 'png'] },
    maxItems: { image_urls: 10 },
    custom: seedreamSize,
  },
  {
    endpointId: 'bytedance/seedream/v5/pro/text-to-image',
    required: ['prompt'],
    enums: { output_format: ['jpeg', 'png'] },
    custom: seedreamSize,
  },
  {
    endpointId: 'openai/gpt-image-2.6/sunburst/edit',
    required: ['prompt', 'image_urls'],
    enums: { quality: GPT_QUALITY, reasoning_effort: ['low', 'medium', 'high'], output_format: ['jpeg', 'png', 'webp', 'gif'] },
    maxItems: { image_urls: 16 },
    maxPromptLength: 32_000,
    custom: gptSize,
  },
  {
    endpointId: 'openai/gpt-image-2.6/sunburst/text-to-image',
    required: ['prompt'],
    enums: { quality: GPT_QUALITY, reasoning_effort: ['low', 'medium', 'high'], output_format: ['jpeg', 'png', 'webp', 'gif', 'svg'] },
    maxPromptLength: 32_000,
    custom: gptSize,
  },
  {
    endpointId: 'minimax/h3-max/reference-to-video',
    required: ['prompt', 'prompt_expansion_mode'],
    enums: { resolution: H3_RESOLUTIONS, aspect_ratio: H3_RATIOS, prompt_expansion_mode: ['disabled', 'balanced', 'quality'] },
    ranges: { duration: [0.92, 15] },
    maxItems: { reference_image_urls: 9, reference_video_urls: 3, reference_audio_urls: 3 },
    maxPromptLength: 50_000,
    // "Reference images, videos, and audio clips must add up to at most 12 files."
    custom: (input) => {
      const count = ['reference_image_urls', 'reference_video_urls', 'reference_audio_urls']
        .map((key) => (Array.isArray(input[key]) ? (input[key] as unknown[]).length : 0))
        .reduce((a, b) => a + b, 0);
      return count > 12 ? `${count} reference files, at most 12` : null;
    },
  },
  {
    endpointId: 'minimax/h3-max/text-to-video',
    required: ['prompt', 'prompt_expansion_mode'],
    enums: { resolution: H3_RESOLUTIONS, aspect_ratio: ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'], prompt_expansion_mode: ['disabled', 'balanced', 'quality'] },
    ranges: { duration: [0.92, 15] },
    maxPromptLength: 50_000,
  },
  {
    endpointId: 'fal-ai/kling-video/v3/pro/image-to-video',
    required: ['start_image_url'],
    enums: { duration: KLING_DURATIONS },
    ranges: { cfg_scale: [0, 1] },
    // negative_prompt maxLength 2500 (şema); prompt için şema sınır vermiyor.
    custom: (input) => (typeof input.negative_prompt === 'string' && input.negative_prompt.length > 2500 ? 'negative_prompt over 2500' : null),
  },
  {
    endpointId: 'fal-ai/kling-video/v3/pro/text-to-video',
    required: [],
    enums: { duration: KLING_DURATIONS, aspect_ratio: ['16:9', '9:16', '1:1'] },
    ranges: { cfg_scale: [0, 1] },
  },
  // Nano Banana 2.1 (OpenAPI 2026-11-28): yalnızca prompt zorunlu, en fazla 14 referans ("Combine up to 14 reference images").
  {
    endpointId: 'google/nano-banana-2.1/edit',
    required: ['prompt'],
    enums: { resolution: ['1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS, thinking_level: ['minimal', 'medium', 'high'] },
    ranges: { num_images: [1, 4] },
    maxItems: { image_urls: 14 },
    maxPromptLength: 50_000,
  },
  {
    endpointId: 'google/nano-banana-2.1',
    required: ['prompt'],
    enums: { resolution: ['1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS, thinking_level: ['minimal', 'medium', 'high'] },
    ranges: { num_images: [1, 4] },
    maxPromptLength: 50_000,
  },
  // Nano Banana 2 (llms.txt 2026-11-28): marka kimliğinin varsayılanı. Yalnızca prompt zorunlu; resolution 0.5K-4K;
  // görseller "count toward the total 14-reference limit". Prompt sınırı belgede yok.
  {
    endpointId: 'fal-ai/nano-banana-2/edit',
    required: ['prompt'],
    enums: { resolution: ['0.5K', '1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS, thinking_level: ['minimal', 'high'] },
    ranges: { num_images: [1, 4] },
    maxItems: { image_urls: 14 },
  },
  {
    endpointId: 'fal-ai/nano-banana-2',
    required: ['prompt'],
    enums: { resolution: ['0.5K', '1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS, thinking_level: ['minimal', 'high'] },
    ranges: { num_images: [1, 4] },
  },
  {
    endpointId: 'fal-ai/nano-banana-pro/edit',
    required: ['prompt'],
    enums: { resolution: ['1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS },
    ranges: { num_images: [1, 4] },
    maxPromptLength: 50_000,
  },
  {
    endpointId: 'fal-ai/nano-banana-pro',
    required: ['prompt'],
    enums: { resolution: ['1K', '2K', '4K'], output_format: ['jpeg', 'png', 'webp'], aspect_ratio: NANO_RATIOS },
    ranges: { num_images: [1, 4] },
    maxPromptLength: 50_000,
  },
];

export function contractFor(endpointId: string): ModelContract | undefined {
  return MODEL_CONTRACTS.find((contract) => contract.endpointId === endpointId);
}

/** Sözleşme ihlalleri; boş dizi = uygun. */
export function checkContract(contract: ModelContract, input: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const field of contract.required) if (input[field] === undefined) problems.push(`missing required ${field}`);
  for (const [field, values] of Object.entries(contract.enums ?? {})) {
    const value = input[field];
    if (value !== undefined && typeof value !== 'object' && !values.includes(value as string | number)) problems.push(`${field}=${String(value)} not in [${values.join(', ')}]`);
  }
  for (const [field, [min, max]] of Object.entries(contract.ranges ?? {})) {
    const value = input[field];
    if (typeof value === 'number' && (value < min || value > max)) problems.push(`${field}=${value} outside ${min}-${max}`);
  }
  for (const [field, max] of Object.entries(contract.maxItems ?? {})) {
    const value = input[field];
    if (Array.isArray(value) && value.length > max) problems.push(`${field} has ${value.length} items, max ${max}`);
  }
  if (contract.maxPromptLength && typeof input.prompt === 'string' && input.prompt.length > contract.maxPromptLength) {
    problems.push(`prompt ${input.prompt.length} chars, max ${contract.maxPromptLength}`);
  }
  const custom = contract.custom?.(input);
  if (custom) problems.push(custom);
  return problems;
}
