import type { SocialGoal } from './social';

/**
 * Restoran kısa videolarında işe yarayan kanca (hook) türleri. Trend hattı (server/services/trends) toplanan
 * reklam ve gönderileri bu listeye göre etiketler; prompt kurucu (services/prompts.ts) bir amaç için en güçlü
 * kancayı seçip videonun ilk saniyesini ona göre yazar. Liste bir izin listesidir: vision modelinin önerdiği
 * başka bir değer kabul edilmez.
 *
 * Kaynaklar (2026-11-28): TikTok yemek reklamı rehberi "Start your videos with a hook in the first three seconds"
 * (https://ads.tiktok.com/business/en/guides/food-advertising-guide); kamera arkası ve malzemeden tabağa biçimleri aynı
 * rehberde; peynir uzaması zincir restoranların viral biçimi (NPR, 2025-12-17). Video modelleri yazı çizemediği için
 * her kancanın ekran yazısı ayrı bir Türkçe şablondur: 3-7 kelime, saniyede 5-10 kelime okunur (TikTok creative
 * best practices).
 */
export const HOOK_TYPES = [
  'sizzle_asmr',
  'food_pull',
  'first_bite',
  'pov_arrival',
  'chef_hands',
  'plating_reveal',
  'satisfying_cut',
  'price_reveal',
  'local_must_try',
  'social_proof',
  'delivery_unbox',
  'ingredients_to_plate',
  'spread_tasting',
  'menu_countdown',
] as const;
export type HookType = (typeof HOOK_TYPES)[number];

/** Biçim: kancanın taşındığı içerik türü (aynı kanca post ve Reels'te farklı çalışır). */
export const HOOK_FORMATS = ['reel', 'story', 'feed_image', 'carousel', 'ad_video'] as const;
export type HookFormat = (typeof HOOK_FORMATS)[number];

export interface HookDefinition {
  id: HookType;
  /** Bu kancanın en iyi hizmet ettiği amaçlar (sırası önemli değil) */
  goals: readonly SocialGoal[];
  /** Videonun ilk saniyesi için prompt cümlesi (yazısız, sesli an dahil) */
  videoHook: string;
  /** Sahnede insan gerekir mi (mekân/yemek fotoğrafıyla da kurulabilir mi) */
  needsPeople: boolean;
  /**
   * Videonun üstüne bindirilen Türkçe ekran yazısı şablonu ({dish}: yemeğin adı). Kancanın "neden"ini (fiyat, iddia)
   * taşır; video modeline çizdirilmez. Yer tutucudan sonra ek yoktur: Türkçe ünlü uyumu ("'nin", "'ını") ada göre
   * değiştiği için sabit bir ek çoğu adda yanlış olurdu.
   */
  overlayTr: string;
}

export const HOOKS: Record<HookType, HookDefinition> = {
  sizzle_asmr: {
    id: 'sizzle_asmr',
    goals: ['product_promo', 'new_product', 'brand_awareness'],
    // Referans fotoğraf tabaktaysa model ızgarayı çizmez (2026-11-28 canlı deneme): an, tabağa yeni inmiş sıcak yemekte kurulur.
    videoHook: 'an extreme close-up of the dish the instant it is set down hot from the grill, fat still crackling and bubbling on the meat and a burst of steam rising, with a loud, crisp sizzle',
    needsPeople: false,
    overlayTr: "Sesini açın: {dish}",
  },
  food_pull: {
    id: 'food_pull',
    goals: ['product_promo', 'new_product'],
    videoHook: 'an extreme close-up as hands tear or pull the dish apart, the inside steaming and the sauce or filling stretching between the two halves',
    needsPeople: true,
    overlayTr: "Bu uzamayı görmelisin",
  },
  first_bite: {
    id: 'first_bite',
    goals: ['product_promo', 'restaurant_promo', 'new_product'],
    videoHook: 'a close-up of a real guest taking the first big bite and reacting with a genuine, wide-eyed smile while still chewing',
    needsPeople: true,
    overlayTr: "İlk lokmada anladım",
  },
  pov_arrival: {
    id: 'pov_arrival',
    goals: ['restaurant_promo', 'special_day'],
    videoHook: 'a point-of-view shot walking through the front door into the warm, busy dining room and straight to a table as the dish arrives',
    needsPeople: false,
    overlayTr: "POV: en iyi {dish} burada",
  },
  chef_hands: {
    id: 'chef_hands',
    goals: ['brand_awareness', 'product_promo'],
    videoHook: 'a tight shot of the cook\'s hands working fast at the grill or counter, flames flaring, as the dish comes together',
    needsPeople: true,
    overlayTr: "Mutfakta neler oluyor?",
  },
  plating_reveal: {
    id: 'plating_reveal',
    goals: ['new_product', 'special_day'],
    videoHook: 'the finished plate slides into frame and a hand turns it slowly to reveal the dish from its best side',
    needsPeople: true,
    overlayTr: "Menüde yeni: {dish}",
  },
  satisfying_cut: {
    id: 'satisfying_cut',
    goals: ['product_promo', 'new_product'],
    videoHook: 'a knife slices cleanly through the dish in one slow stroke, revealing the layers or juicy inside in close-up',
    needsPeople: true,
    overlayTr: "İçini görünce anlayacaksın",
  },
  price_reveal: {
    id: 'price_reveal',
    goals: ['product_promo', 'restaurant_promo'],
    videoHook: 'a generous full spread lands on the table in one move, filling the frame, the kind of moment that makes people ask how much it costs',
    needsPeople: true,
    overlayTr: "Bu sofra kaç lira sence?",
  },
  local_must_try: {
    id: 'local_must_try',
    goals: ['restaurant_promo', 'brand_awareness'],
    videoHook: 'a quick handheld shot from the street onto the restaurant\'s entrance and then straight down to the signature dish on a table, like a local recommending a spot',
    needsPeople: false,
    overlayTr: "Bu şehirde mutlaka dene",
  },
  social_proof: {
    id: 'social_proof',
    goals: ['restaurant_promo', 'brand_awareness', 'special_day'],
    videoHook: 'a lively shot of a full restaurant, guests laughing and reaching across a crowded table of dishes',
    needsPeople: true,
    overlayTr: "Neden hep dolu?",
  },
  delivery_unbox: {
    id: 'delivery_unbox',
    goals: ['product_promo', 'new_product'],
    videoHook: 'hands open a delivery box on a home table and steam rises from the dish inside, exactly as it looks in the restaurant',
    needsPeople: true,
    overlayTr: "Kapına geldiği gibi: {dish}",
  },
  ingredients_to_plate: {
    id: 'ingredients_to_plate',
    goals: ['new_product', 'brand_awareness'],
    videoHook: 'the raw ingredients of the dish laid out on the counter, then a hard cut to the finished, steaming plate in the same spot',
    needsPeople: false,
    overlayTr: "Malzemeden tabağa: {dish}",
  },
  spread_tasting: {
    id: 'spread_tasting',
    goals: ['restaurant_promo', 'product_promo', 'special_day'],
    videoHook: 'a table crowded with dishes and hands reaching in to taste one after another in quick succession, with real eating sounds',
    needsPeople: true,
    overlayTr: "Bütün menüyü denedik",
  },
  menu_countdown: {
    id: 'menu_countdown',
    goals: ['restaurant_promo', 'brand_awareness'],
    videoHook: 'quick cuts between three signature plates set down one after another, each held for a beat, saving the best-looking one for last',
    needsPeople: false,
    overlayTr: "Burada denenmesi gereken 3 şey",
  },
};

/** Trend verisi yokken her amacın varsayılan kancası (creator senaryolarının ilk saniyesi). */
export const DEFAULT_HOOK_FOR_GOAL: Record<SocialGoal, HookType> = {
  product_promo: 'food_pull',
  restaurant_promo: 'pov_arrival',
  new_product: 'plating_reveal',
  brand_awareness: 'chef_hands',
  special_day: 'social_proof',
};

/**
 * Şablonu doldurur; şablondaki bir yer tutucunun değeri yoksa null (yarım yazı videoya basılmaz).
 */
export function fillOverlay(template: string, vars: { dish?: string | null }): string | null {
  if (template.includes('{dish}') && !vars.dish?.trim()) return null;
  return template.replaceAll('{dish}', vars.dish?.trim() ?? '');
}
