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
  /** Modele eklenen stil tarifi. `restaurant` teması, restoranın feast menü temasından üretilir. */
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
      'clean minimal studio setup, seamless light background, soft diffused lighting, subtle natural shadow, centered composition',
  },
  {
    id: 'rustic-wood',
    swatch: ['#7C4A2D', '#E7C9A9'],
    prompt:
      'rustic wooden table, linen napkin, warm natural window light, cozy homemade atmosphere, shallow depth of field',
  },
  {
    id: 'dark-moody',
    swatch: ['#1C1917', '#B45309'],
    prompt:
      'dark moody food photography, black slate surface, dramatic low-key side lighting, rich deep contrast',
  },
  {
    id: 'bright-fresh',
    swatch: ['#FDE68A', '#86EFAC'],
    prompt:
      'bright and fresh look, vibrant colors, daylight, pastel background, fresh herbs and raw ingredients around the plate',
  },
  {
    id: 'street-food',
    swatch: ['#F97316', '#1F2937'],
    prompt:
      'urban street food vibe, kraft paper wrapping, neon accent lights, energetic close-up handheld composition',
  },
  {
    id: 'fine-dining',
    swatch: ['#0F172A', '#E2E8F0'],
    prompt:
      'fine dining plating on elegant porcelain, white tablecloth, refined minimal garnish, soft spotlight, luxury restaurant ambience',
  },
];

export function getTheme(id: ThemeId): ThemePreset {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}
