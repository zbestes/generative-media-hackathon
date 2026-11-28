/**
 * Normal moddaki hazır tema seçenekleri.
 * İsim/açıklama metinleri i18n sözlüğünde (themes.<id>) tutulur; burada yalnızca
 * görsel önizleme renkleri ve modele gidecek prompt parçası bulunur.
 */
export const THEME_IDS = [
  'restaurant',
  'minimal-studio',
  'rustic-wood',
  'dark-moody',
  'bright-fresh',
  'street-food',
  'fine-dining',
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export interface ThemePreset {
  id: ThemeId;
  /** Tema kartında gösterilen iki renk */
  swatch: [string, string];
  /**
   * Modele eklenen sahne tarifi: zemin ve ışık, tam cümle olarak (anahtar kelime listesi değil).
   * Kamera açısı ve lens burada yer almaz; bunlar prompts.ts içindeki temel prompt'a aittir, çünkü
   * aynı tema görsel ve video üretiminde kullanılır. `restaurant` teması feast verisinden üretilir.
   */
  prompt: string;
}

export const THEMES: ThemePreset[] = [
  {
    id: 'restaurant',
    swatch: ['#101828', '#FF3434'],
    prompt: '',
  },
  {
    id: 'minimal-studio',
    swatch: ['#F5F5F4', '#D6D3D1'],
    prompt:
      'Set in a clean, minimal studio on a seamless light backdrop, lit by soft diffused light that leaves a subtle natural shadow',
  },
  {
    id: 'rustic-wood',
    swatch: ['#7C4A2D', '#E7C9A9'],
    prompt:
      'Set on a rustic wooden table with a linen napkin beside the plate, in warm natural window light with a cozy, homemade feel',
  },
  {
    id: 'dark-moody',
    swatch: ['#1C1917', '#B45309'],
    prompt:
      'Set on a black slate surface against a dark background, with dramatic low-key side lighting and deep, rich contrast',
  },
  {
    id: 'bright-fresh',
    swatch: ['#FDE68A', '#86EFAC'],
    prompt:
      'Set on a pastel surface in bright daylight, with vibrant colors and a few fresh herbs and raw ingredients scattered around the plate',
  },
  {
    id: 'street-food',
    swatch: ['#F97316', '#1F2937'],
    prompt:
      'Set in an urban street food scene with kraft paper wrapping and neon accent lights in the background, framed close and energetic as if handheld',
  },
  {
    id: 'fine-dining',
    swatch: ['#0F172A', '#E2E8F0'],
    prompt:
      'Plated on elegant porcelain over a white tablecloth with refined, minimal garnish, under a soft spotlight in an upscale restaurant',
  },
];

export function getTheme(id: ThemeId): ThemePreset {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}
