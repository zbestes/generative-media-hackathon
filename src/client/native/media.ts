/** Sunucunun döndürdüğü göreli medya yolu öneki (bkz. src/server/lib/storage.ts). */
const MEDIA_PREFIX = '/media/';

/** Medya adresi taşıyan alanlar: DTO'lardaki tüm medya alanları `...Url` adını taşır (src/shared/types.ts). */
function isUrlField(key: string): boolean {
  return key === 'url' || key.endsWith('Url');
}

/**
 * Uygulama içinde SPA capacitor://localhost'tan sunulur; /media/... yolları oradaki pakete çözülür ve kırılır.
 * Bu fonksiyon API yanıtındaki URL alanlarından `/media/` ile başlayanları sunucunun mutlak adresine çevirir.
 * Kullanıcı metinlerine (ad, açıklama, istem) dokunmaz. Girdiyi değiştirmez, yeni bir değer döndürür.
 * Web istemcisinde etkisizdir (origin boş).
 */
export function withAbsoluteMedia<T>(value: T, origin: string): T {
  if (!origin) return value;
  return rewrite(value, origin, false) as T;
}

function rewrite(value: unknown, origin: string, urlField: boolean): unknown {
  if (typeof value === 'string') return urlField && value.startsWith(MEDIA_PREFIX) ? `${origin}${value}` : value;
  if (Array.isArray(value)) return value.map((item) => rewrite(item, origin, urlField));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, rewrite(item, origin, isUrlField(key))]));
  }
  return value;
}
