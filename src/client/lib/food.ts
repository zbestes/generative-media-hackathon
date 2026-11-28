/**
 * Depodaki dekoratif yemek fotoğrafları (src/client/assets/food). Klasöre konan her .webp
 * derleme anında eklenir; dosya adı anahtardır.
 */
const modules = import.meta.glob<string>('../assets/food/*.webp', { eager: true, query: '?url', import: 'default' });

function keyOf(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1);
  return file.slice(0, file.lastIndexOf('.'));
}

const PHOTOS: ReadonlyArray<{ key: string; url: string }> = Object.entries(modules)
  .map(([path, url]) => ({ key: keyOf(path), url }))
  .sort((a, b) => a.key.localeCompare(b.key));

/** Tüm fotoğrafların adresleri, ada göre sıralı. */
export const FOOD_PHOTOS: readonly string[] = PHOTOS.map((photo) => photo.url);

/** Adıyla bir fotoğraf (ör. 'kebap'); klasörde yoksa ilk fotoğraf. */
export function foodPhoto(key: string): string {
  return (PHOTOS.find((photo) => photo.key === key) ?? PHOTOS[0]).url;
}
