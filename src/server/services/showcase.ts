import type { DishImageDTO } from '../../shared/types';

/** Yalnızca feast'in döndürdüğü https görselleri vitrine çıkar (http, data: ve bozuk adresler elenir). */
function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Ana sayfa vitrini için yemek görsellerini seçer: feast'ten gelen görseli olan ürünler,
 * her görsel bir kez (aynı restoran iki projeye bağlanabilir), en fazla `max` adet.
 * Burada görsel üretilmez; liste tümüyle feast menüsünden senkronlanan ürünlerden gelir.
 */
export function pickDishImages(rows: ReadonlyArray<{ name: string; feastImageUrl: string | null }>, max: number): DishImageDTO[] {
  const seen = new Set<string>();
  const dishes: DishImageDTO[] = [];
  for (const { name, feastImageUrl } of rows) {
    if (dishes.length >= max) break;
    if (!feastImageUrl || !isHttpsUrl(feastImageUrl) || seen.has(feastImageUrl)) continue;
    seen.add(feastImageUrl);
    dishes.push({ name, imageUrl: feastImageUrl });
  }
  return dishes;
}
