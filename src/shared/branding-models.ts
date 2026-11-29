import type { BrandingItem } from './branding';

/**
 * Marka kimliği model testi (feast Coffee, 2026-11): her ürün için 5 modelin 1-5 puanı (5 en iyi).
 * Puanları restoran sahibi verdi; fal ajanının matrisinden alındı.
 *  - `estimated`: o versiyon testte üretilemedi (geçici fal hatası) ya da yorum yapılmadı; puan modelin
 *    ortalamasıyla dolduruldu.
 *  - Testte birden fazla satıra karşılık gelen ürünlerde satırların ortalaması alındı:
 *    takeaway_box = paket servis kutusu + pasta kutusu; food_packaging = kahve paketi + pastane poşeti + sandviç kağıdı.
 *  - Logo satırındaki Krea puanı Krea 2 Large'a aitti; Krea 3 Edit'e tahmini olarak yazıldı.
 *
 * Varsayılan model (BRANDING_DEFAULT_MODEL) her ürünün en yüksek puanlısıdır. Eşitlikte yazı kalitesi
 * (Nano Banana 2) ve sahibin yorumları belirleyici oldu. Kullanıcı sihirbazın "Gelişmiş" bölümünden değiştirebilir.
 */
export const BRANDING_BENCHMARK_MODELS = [
  'gpt-image-2-edit',
  'nano-banana-2-edit',
  'krea-3-edit',
  'kling-o3-image-edit',
  'grok-imagine-edit',
] as const;
export type BrandingBenchmarkModel = (typeof BRANDING_BENCHMARK_MODELS)[number];

export interface BrandingModelScore {
  score: number;
  estimated?: boolean;
}

const s = (score: number, estimated = false): BrandingModelScore => (estimated ? { score, estimated } : { score });

export const BRANDING_MODEL_SCORES: Record<BrandingItem, Record<BrandingBenchmarkModel, BrandingModelScore>> = {
  logo: {
    'gpt-image-2-edit': s(5),
    'nano-banana-2-edit': s(2),
    'krea-3-edit': s(3, true),
    'kling-o3-image-edit': s(1),
    'grok-imagine-edit': s(4),
  },
  cup: {
    'gpt-image-2-edit': s(2),
    'nano-banana-2-edit': s(5),
    'krea-3-edit': s(4),
    'kling-o3-image-edit': s(3),
    'grok-imagine-edit': s(1),
  },
  napkin: {
    'gpt-image-2-edit': s(3),
    'nano-banana-2-edit': s(3.6, true),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(2),
    'grok-imagine-edit': s(4),
  },
  takeaway_box: {
    'gpt-image-2-edit': s(3.9),
    'nano-banana-2-edit': s(3.3),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(2),
    'grok-imagine-edit': s(3),
  },
  takeaway_bag: {
    'gpt-image-2-edit': s(3.7, true),
    'nano-banana-2-edit': s(4),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(4),
    'grok-imagine-edit': s(3),
  },
  food_packaging: {
    'gpt-image-2-edit': s(3.7),
    'nano-banana-2-edit': s(3.7, true),
    'krea-3-edit': s(3.7, true),
    'kling-o3-image-edit': s(2.3),
    'grok-imagine-edit': s(3.3),
  },
  menu: {
    'gpt-image-2-edit': s(4),
    'nano-banana-2-edit': s(5),
    'krea-3-edit': s(2),
    'kling-o3-image-edit': s(1),
    'grok-imagine-edit': s(2, true),
  },
  business_card: {
    'gpt-image-2-edit': s(3.7, true),
    'nano-banana-2-edit': s(5),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(4),
    'grok-imagine-edit': s(3),
  },
  uniform: {
    'gpt-image-2-edit': s(3.7, true),
    'nano-banana-2-edit': s(3.6, true),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(4),
    'grok-imagine-edit': s(2),
  },
  signage: {
    'gpt-image-2-edit': s(4),
    'nano-banana-2-edit': s(4),
    'krea-3-edit': s(4),
    'kling-o3-image-edit': s(4),
    'grok-imagine-edit': s(2),
  },
  sticker: {
    'gpt-image-2-edit': s(3.7, true),
    'nano-banana-2-edit': s(2),
    'krea-3-edit': s(4),
    'kling-o3-image-edit': s(5),
    'grok-imagine-edit': s(4),
  },
  // Testte yoktu: modellerin genel ortalaması.
  other: {
    'gpt-image-2-edit': s(3.7, true),
    'nano-banana-2-edit': s(3.7, true),
    'krea-3-edit': s(3.5, true),
    'kling-o3-image-edit': s(2.8, true),
    'grok-imagine-edit': s(2.9, true),
  },
};

/** Her ürünün varsayılan modeli: testte en yüksek puanlı (eşitlikte sahibin yorumları). */
export const BRANDING_DEFAULT_MODEL: Record<BrandingItem, BrandingBenchmarkModel> = {
  logo: 'gpt-image-2-edit',
  cup: 'nano-banana-2-edit',
  napkin: 'grok-imagine-edit',
  takeaway_box: 'gpt-image-2-edit',
  takeaway_bag: 'nano-banana-2-edit',
  // Puanlar yakın; sahibin yorumu: "kahve paketinde, kese kağıdında, sandviçte GPT daha iyi".
  food_packaging: 'gpt-image-2-edit',
  menu: 'nano-banana-2-edit',
  business_card: 'nano-banana-2-edit',
  uniform: 'kling-o3-image-edit',
  // Hepsi 4 (Grok hariç); tabelada yazı var, yazıda en iyisi Nano Banana 2.
  signage: 'nano-banana-2-edit',
  sticker: 'kling-o3-image-edit',
  other: 'nano-banana-2-edit',
};

export function brandingModelScore(item: BrandingItem, modelKey: string): BrandingModelScore | null {
  return (BRANDING_MODEL_SCORES[item] as Record<string, BrandingModelScore>)[modelKey] ?? null;
}
