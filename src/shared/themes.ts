/**
 * Normal moddaki hazır tema seçenekleri.
 * İsim/açıklama metinleri i18n sözlüğünde (themes.<id>) tutulur; burada yalnızca
 * görsel önizleme renkleri ve modele gidecek prompt parçası bulunur.
 */
export const THEME_IDS = [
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
   * aynı tema görsel ve video üretiminde kullanılır.
   *
   * Gerçekçilik için her tarif şu sırayı izler (belirsiz tarif modelde pürüzsüz, "AI görünümlü" sonuç verir):
   * 1. Somut zemin ve dekor: malzeme adı ve doğal kusurları (damar, çizik, kırışık kâğıt, kırıntı).
   * 2. Işık: kaynağı, yönü, yumuşaklığı ve sıcaklığı; gölgenin nereye düştüğü.
   * 3. Arka plan: nasıl karardığı/flulaştığı.
   * 4. Renk işleme ve fotoğraf türü (film, editoryal, katalog); aşırı doygunluk ve parlaklık yerine doğal doku.
   */
  prompt: string;
  /**
   * Restoran fotoğrafı verildiğinde kullanılan ikincil stil: yalnızca ışık ve renk işleme, zemin/dekor/tabak yok.
   * Sahneyi restoranın kendi ortamı kurar; tema onu yalnızca bu yöne yaklaştırır. "... look:" ile başlar.
   */
  mood: string;
  /**
   * Tema yemeği kendi tabağına/kabına alır (ör. fine dining porseleni). Menü fotoğrafı düzenlemesinde
   * "tabağı koru" yerine "yemeği bu tabağa al" denir; yemeğin kendisi yine aynen korunur.
   */
  replacesPlate?: boolean;
}

export const THEMES: ThemePreset[] = [
  {
    id: 'minimal-studio',
    swatch: ['#F5F5F4', '#D6D3D1'],
    prompt:
      'Set on a seamless matte off-white paper backdrop that curves up behind the plate, with the faint texture of the paper visible up close. A single large softbox from the upper left gives soft, even light with a gentle falloff across the backdrop and a soft, natural contact shadow under the plate. Neutral, true-to-life white balance and restrained contrast, like a clean commercial catalogue photograph, with real food textures and small natural imperfections rather than a glossy, airbrushed finish',
    mood: 'a clean, calm look: soft, even light with gentle shadows, neutral true-to-life white balance and restrained contrast',
  },
  {
    id: 'rustic-wood',
    swatch: ['#7C4A2D', '#E7C9A9'],
    prompt:
      'Set on a weathered oak farmhouse table with visible grain, fine knife marks and slightly worn edges, with a crumpled undyed linen napkin, a small bowl of coarse salt and a few crumbs scattered naturally on the wood. Soft late-morning window light falls from one side, leaving gentle shadows on the far side of the plate, while the background fades into a warm, dim kitchen. Muted, warm color grading like a film photograph, with natural highlights and slight imperfections that make the dish look freshly served rather than staged',
    mood: 'a warm, homely look: soft window light from one side, gentle shadows and muted, warm film-like color grading',
  },
  {
    id: 'dark-moody',
    swatch: ['#1C1917', '#B45309'],
    prompt:
      'Set on a rough, matte black slate surface with fine chalky texture, against a near-black background that falls off into deep shadow. A single soft light from behind and to the side rims the edges of the food and catches real highlights on sauces and glazes, while the front stays in gentle shadow. Rich, deep tones with crushed blacks but intact detail in the food, warm amber undertones and subtle visible steam or sheen, like a moody editorial cookbook photograph, never flat or evenly lit',
    mood: 'a dark, dramatic look: low-key light from a single soft source behind and to the side, deep shadows, glowing highlights on sauces and glazes, rich dark tones and warm amber undertones',
  },
  {
    id: 'bright-fresh',
    swatch: ['#FDE68A', '#86EFAC'],
    prompt:
      'Set on a matte pale sage or soft butter-yellow surface in bright, airy late-morning daylight from a nearby window, with crisp but soft-edged shadows. Clean, fresh colors that stay natural rather than oversaturated, high-key exposure with real texture in the highlights, like a modern lifestyle food magazine photograph',
    mood: 'a bright, fresh look: airy daylight, crisp but soft-edged shadows, high-key exposure and clean, natural colors',
  },
  {
    id: 'street-food',
    swatch: ['#F97316', '#1F2937'],
    prompt:
      'Set on a scratched stainless steel counter at a busy street food stall at night, with the food served on slightly crinkled, grease-spotted kraft paper. Warm tungsten light from the stall falls on the food, while out-of-focus neon signs and string lights glow in pink, teal and orange bokeh in the background. Gritty, high-contrast urban color grading with natural film grain and a slight warmth, capturing an authentic, lived-in moment rather than a polished studio setup',
    mood: 'a lively street-food look: warm tungsten light, high contrast and gritty, slightly warm color grading with natural film grain',
  },
  {
    id: 'fine-dining',
    swatch: ['#0F172A', '#E2E8F0'],
    replacesPlate: true,
    prompt:
      'Served on fine matte white porcelain on a crisp, lightly textured white linen tablecloth, with polished silverware and a stemmed wine glass softly out of focus nearby. A narrow, warm overhead spotlight isolates the plate while the elegant dining room behind falls into soft, dark bokeh with a few warm points of candlelight. Refined, quiet color grading with deep shadows and soft highlights, precise and minimal garnish, like a photograph for a high-end restaurant review',
    mood: 'a refined fine-dining look: a narrow, warm spotlight on the plate, deep surrounding shadows, soft highlights and quiet, elegant color grading',
  },
];

export function getTheme(id: ThemeId): ThemePreset {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0];
}
