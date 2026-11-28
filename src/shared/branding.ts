import type { AspectRatio } from './schemas';

/**
 * Marka kimliği (Branding Studio) sihirbazının seçenekleri. İstemci adımları, sunucu doğrulaması ve
 * prompt şablonları (src/server/services/prompts.ts → buildBrandingPrompt) bu listeleri paylaşır.
 * Seçenek kimlikleri tüm sorular arasında tekildir: i18n'de `branding.choices.<id>`, prompt'ta tek bir
 * İngilizce ifade tablosu kullanılır.
 */

export const BRANDING_ITEMS = [
  'logo',
  'cup',
  'napkin',
  'takeaway_box',
  'takeaway_bag',
  'food_packaging',
  'menu',
  'business_card',
  'uniform',
  'signage',
  'sticker',
  'other',
] as const;
export type BrandingItem = (typeof BRANDING_ITEMS)[number];

export const BRANDING_STYLES = ['minimal', 'premium', 'playful', 'traditional', 'vintage', 'natural', 'existing'] as const;
export type BrandingStyle = (typeof BRANDING_STYLES)[number];

/** Referans görselin rolü: mevcut logo korunur, mevcut tasarımların dili sürdürülür, beğenilenlerden ilham alınır. */
export const BRANDING_REFERENCE_ROLES = ['logo', 'brand_design', 'inspiration'] as const;
export type BrandingReferenceRole = (typeof BRANDING_REFERENCE_ROLES)[number];

/** Sade konsept (düz, önden sunum) / gerçekçi ürün mockup'ı / ikisi (mockup, konseptten üretilir). */
export const BRANDING_OUTPUTS = ['concept', 'mockup', 'both'] as const;
export type BrandingOutput = (typeof BRANDING_OUTPUTS)[number];

/** Ürüne göre değişen sorular; her sorunun seçenekleri. İlk seçenek varsayılandır. */
export const BRANDING_ITEM_QUESTIONS = {
  logo: {
    logoType: ['wordmark', 'icon_text', 'emblem', 'monogram'],
    typography: ['type_sans', 'type_serif', 'type_script', 'type_hand', 'type_display'],
    character: ['char_friendly', 'char_elegant', 'char_bold', 'char_heritage', 'char_playful'],
  },
  cup: {
    cupSize: ['cup_medium', 'cup_small', 'cup_large'],
    material: ['single_wall', 'double_wall', 'kraft', 'clear_plastic'],
  },
  napkin: {
    material: ['white_paper', 'kraft', 'linen'],
    print: ['print_corner', 'print_center', 'print_pattern'],
  },
  takeaway_box: {
    boxType: ['meal_box', 'burger_box', 'pizza_box', 'noodle_box', 'pastry_box'],
    material: ['kraft', 'white_board', 'sugarcane'],
  },
  takeaway_bag: {
    bagType: ['handle_bag', 'flat_bag', 'tote_bag'],
    material: ['kraft', 'white_paper', 'cotton'],
  },
  food_packaging: {
    packType: ['wrap_paper', 'sandwich_box', 'salad_bowl', 'soup_cup', 'sauce_cup'],
    material: ['kraft', 'white_paper', 'sugarcane', 'clear_plastic'],
  },
  menu: {
    menuFormat: ['menu_single', 'menu_bifold', 'menu_trifold', 'menu_board'],
    material: ['matte_paper', 'kraft', 'leather', 'wood'],
  },
  business_card: {
    orientation: ['horizontal', 'vertical'],
    finish: ['finish_matte', 'finish_foil', 'finish_emboss', 'kraft'],
  },
  uniform: {
    garment: ['apron', 'chef_jacket', 'tshirt', 'cap'],
    material: ['cotton', 'denim', 'linen', 'leather'],
  },
  signage: {
    signType: ['fascia', 'blade_sign', 'neon_sign', 'lightbox'],
    material: ['wood', 'metal', 'neon', 'acrylic'],
  },
  sticker: {
    stickerType: ['seal_sticker', 'product_label', 'bottle_label', 'box_seal'],
    material: ['matte_paper', 'glossy', 'kraft', 'transparent'],
  },
  other: {},
} as const satisfies Record<BrandingItem, Record<string, readonly string[]>>;

/** Logo dışındaki tüm ürünlerde sorulan ortak sorular. */
export const BRANDING_COLOR_PREFERENCES = ['brand_colors', 'monochrome', 'earthy', 'vibrant', 'pastel', 'dark_gold'] as const;
export const BRANDING_LOGO_PLACEMENTS = ['place_center', 'place_corner', 'place_large', 'place_repeat'] as const;
export const BRANDING_PATTERNS = ['pattern_none', 'pattern_geometric', 'pattern_food', 'pattern_traditional', 'pattern_hand', 'pattern_type'] as const;
export type BrandingColorPreference = (typeof BRANDING_COLOR_PREFERENCES)[number];
export type BrandingLogoPlacement = (typeof BRANDING_LOGO_PLACEMENTS)[number];
export type BrandingPattern = (typeof BRANDING_PATTERNS)[number];

export const BRANDING_NAME_MAX = 60;
export const BRANDING_SLOGAN_MAX = 80;
export const BRANDING_TEXT_MAX = 160;
export const BRANDING_EXTRA_MAX = 400;
export const BRANDING_OTHER_MAX = 60;
export const BRANDING_MAX_COLORS = 5;
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

/** feast profilindeki logoyu referans olarak kullanmak için sabit kimlik. */
export const RESTAURANT_LOGO_REF_ID = 'feast';

export function brandingQuestions(item: BrandingItem): Record<string, readonly string[]> {
  return BRANDING_ITEM_QUESTIONS[item];
}

/** Her sorunun ilk seçeneği: sihirbaz bu cevaplarla başlar. */
export function defaultBrandingAnswers(item: BrandingItem): Record<string, string> {
  return Object.fromEntries(Object.entries(brandingQuestions(item)).map(([question, options]) => [question, options[0]]));
}

/** Ürünün sunumuna uygun oran (konsept ve mockup aynı oranda üretilir). */
export function brandingAspectRatio(item: BrandingItem): AspectRatio {
  switch (item) {
    case 'logo':
    case 'napkin':
    case 'sticker':
    case 'other':
      return '1:1';
    case 'menu':
      return '3:4';
    case 'signage':
      return '16:9';
    default:
      return '4:5';
  }
}
