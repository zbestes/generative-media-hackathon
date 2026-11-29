import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { z } from 'zod';
import type { DishImageDTO, RestaurantLogoDTO } from '../../shared/types';
import type { FeastClient } from './feast';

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

/**
 * Vitrinde gösterilebilen logo: https. Gömülü (`data:image/`) görseller yalnızca mock feast'in örnek restoranıdır;
 * canlı feast'te gösterilmez, yoksa eski mock projeler bantta gerçek restoran gibi görünür.
 */
export function isDisplayableLogo(url: string | null, allowEmbedded: boolean): url is string {
  return Boolean(url) && (url!.startsWith('https://') || (allowEmbedded && url!.startsWith('data:image/')));
}

/** Restoranlardan vitrin logoları: gösterilebilen logosu olanlar, her restoran bir kez, en fazla `max`. */
export function pickRestaurantLogos(
  restaurants: ReadonlyArray<{ id: string; name: string; logoUrl: string | null }>,
  max: number,
  allowEmbedded = false,
): RestaurantLogoDTO[] {
  const seen = new Set<string>();
  const logos: RestaurantLogoDTO[] = [];
  for (const { id, name, logoUrl } of restaurants) {
    if (logos.length >= max) break;
    if (!isDisplayableLogo(logoUrl, allowEmbedded) || seen.has(id)) continue;
    seen.add(id);
    logos.push({ name, logoUrl });
  }
  return logos;
}

export interface Showcase {
  logos: RestaurantLogoDTO[];
  dishes: DishImageDTO[];
}

/** Bir feast hesabının restoran logolarını ve menü görsellerini okur (yalnızca GET). */
export async function loadShowcase(client: FeastClient, max: number, allowEmbedded = false): Promise<Showcase> {
  const [restaurants, products] = await Promise.all([client.listRestaurants(), client.listProducts()]);
  return {
    logos: pickRestaurantLogos(restaurants, max, allowEmbedded),
    dishes: pickDishImages(
      products.map((product) => ({ name: product.name, feastImageUrl: product.imageUrl })),
      max,
    ),
  };
}

interface ShowcaseCacheOptions {
  /** Başarılı bir okumanın geçerlilik süresi. */
  ttlMs: number;
  /** Okuma başarısız olunca tekrar denemeden önce beklenen süre (feast'i her ziyarette yormamak için). */
  retryMs: number;
  now?: () => number;
  onError?: (error: unknown) => void;
}

/**
 * Vitrin önbelleği: ana sayfa her açıldığında feast'e gidilmez (okuma limiti dakikada 120). Aynı anda gelen
 * istekler tek okumayı bekler. Okuma başarısız olursa son iyi sonuç döner; hata ziyaretçiye hiç ulaşmaz.
 */
export function createShowcaseCache(load: () => Promise<Showcase>, options: ShowcaseCacheOptions) {
  const now = options.now ?? Date.now;
  let value: Showcase | null = null;
  let refreshAt = 0;
  let inflight: Promise<void> | null = null;

  return {
    async get(): Promise<Showcase | null> {
      if (now() < refreshAt) return value;
      inflight ??= load()
        .then((loaded) => {
          value = loaded;
          refreshAt = now() + options.ttlMs;
        })
        .catch((error: unknown) => {
          refreshAt = now() + options.retryMs;
          options.onError?.(error);
        })
        .finally(() => {
          inflight = null;
        });
      await inflight;
      return value;
    },
  };
}

/** feast'in herkese açık "yakındaki restoranlar" yanıtından kullanılan alanlar (feast mobil uygulamasıyla aynı uç). */
const publicRestaurantSchema = z.object({
  id: z.number(),
  name: z.string(),
  profile_picture_url: z.string().nullish(),
  is_anonymous: z.boolean().nullish(),
});

export interface PublicRestaurantSource {
  /** feast arka ucu, ör. https://mutfak.feast.tr */
  baseUrl: string;
  /** Sorgulanan noktalar [boylam, enlem]; her biri en yakın 60–100 restoranı döndürür. */
  points: ReadonlyArray<readonly [number, number]>;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/**
 * feast'teki gerçek restoranlar ve profil fotoğrafları. feast geliştirici API'sinde restoran listeleyen herkese açık
 * bir uç yoktur; feast mobil uygulamasının kullandığı `GET /rsts/get-nearest-url` ise anahtarsız, yalnızca okumadır
 * ve Cloudflare'de önbelleklenir. Anonim işaretli restoranlar (is_anonymous) gösterilmez.
 */
export async function loadPublicRestaurantLogos(source: PublicRestaurantSource, max: number): Promise<RestaurantLogoDTO[]> {
  const fetchImpl = source.fetch ?? fetch;
  const lists = await Promise.all(
    source.points.map(async ([lon, lat]) => {
      const url = `${source.baseUrl}/rsts/get-nearest-url?x=${lon}&y=${lat}`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(source.timeoutMs ?? 10_000) });
      if (!res.ok) throw Object.assign(new Error('feast public restaurants request failed'), { code: `HTTP_${res.status}` });
      return z.array(publicRestaurantSchema).parse(await res.json());
    }),
  );
  return pickRestaurantLogos(
    lists.flat().filter((restaurant) => !restaurant.is_anonymous).map((restaurant) => ({
      id: String(restaurant.id),
      name: restaurant.name.trim(),
      logoUrl: restaurant.profile_picture_url ?? null,
    })),
    max,
  );
}

/** Bant avatarı 56–64 px gösterilir; 128 px iki kat yoğunlukta keskin kalır. */
const THUMB_SIZE = 128;
const THUMB_MAX_SOURCE_BYTES = 5 * 1024 * 1024;
const THUMB_CONCURRENCY = 6;
/**
 * Eşikler feast'teki 53 profil fotoğrafının ölçümünden (2026-11-28):
 * - Kenar sapması ≤ 32: düz ya da hafif dokulu zeminli logo (Döner Records 0, Gönen 1, Sargın 25, Define 29); bütünüyle
 *   gösterilir. 12 ile başlanmıştı ama 13–30 arası logo kartlarının yazısı kırpılıyordu. Üstü (Swivel 44, Shun 68,
 *   Çınar 69, daireyi dolduran yuvarlak logolar 128+): fotoğraf ya da taşan tasarım, daireyi doldurur.
 * - İçerik en/boy > 2.3: daire içinde okunmayan ince yazı (KungFu 15.9, Orta Kahve 7.4, Everyday Pizza 5.9...).
 */
const SOLID_EDGE_MAX_DEVIATION = 32;
const MAX_CONTENT_ASPECT = 2.3;
/**
 * Düz zeminli logo, dairenin bu oranındaki çapa sığdırılır (kenarla arasında eşit nefes payı). En/boy oranı r olan
 * dikdörtgen, çapı D olan daireye w² + h² = D² ile sığar: kare logo %62 genişlik alır (köşeleri daireye değmez),
 * 2:1 geniş logo %79 (yazısı büyür). Önce herkes aynı %72 kutuya konuyordu: kareler kenara değiyor, geniş
 * logolar küçücük kalıyordu (2026-11-28).
 */
const LOGO_DIAMETER = 0.88;
/** Avatar kuralı değişince eski küçük görseller yeniden üretilsin diye dosya adına katılır. */
const THUMB_VERSION = 'circle-v4';

interface ThumbnailDeps {
  fetch?: typeof fetch;
  /** Göreli medya yolunda dosya var mı (bir kez üretilir). */
  exists: (relPath: string) => boolean;
  write: (relPath: string, data: Buffer) => Promise<void>;
  /** Göreli yoldan istemcinin kullanacağı adres (/media/...). */
  toUrl: (relPath: string) => string;
}

/** Kenar piksellerinin ortalama rengi ve ondan sapması (düz zemin mi?). */
async function edgeColor(source: Buffer): Promise<{ color: { r: number; g: number; b: number }; deviation: number }> {
  const side = 96;
  const { data } = await sharp(source).resize(side, side, { fit: 'fill' }).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixels: number[][] = [];
  for (let i = 0; i < side; i += 1) {
    for (const [x, y] of [[i, 0], [i, side - 1], [0, i], [side - 1, i]]) {
      const at = (y * side + x) * 3;
      pixels.push([data[at], data[at + 1], data[at + 2]]);
    }
  }
  const mean = [0, 1, 2].map((c) => pixels.reduce((sum, p) => sum + p[c], 0) / pixels.length);
  const deviation = Math.sqrt(pixels.reduce((sum, p) => sum + [0, 1, 2].reduce((acc, c) => acc + (p[c] - mean[c]) ** 2, 0), 0) / pixels.length);
  const [r, g, b] = mean.map(Math.round);
  return { color: { r, g, b }, deviation };
}

/**
 * Profil fotoğrafını daireye sığan 128 px WebP'ye çevirir; daireye yakışmayanı eler (null).
 * Düz zeminli logo bütünüyle görünür ve daire logonun kendi zemin rengini alır; fotoğraf daireyi doldurur.
 */
export async function toCircleAvatar(source: Buffer): Promise<Buffer | null> {
  const { color, deviation } = await edgeColor(source);
  if (deviation > SOLID_EDGE_MAX_DEVIATION) {
    return sharp(source).resize(THUMB_SIZE, THUMB_SIZE, { fit: 'cover' }).flatten({ background: '#ffffff' }).webp({ quality: 80 }).toBuffer();
  }
  const trimmed = await sharp(source).flatten({ background: color }).trim({ background: color, threshold: 30 }).toBuffer({ resolveWithObject: true });
  const { width, height } = trimmed.info;
  if (Math.max(width, height) / Math.min(width, height) > MAX_CONTENT_ASPECT) return null;
  const aspect = width / height;
  const diameter = THUMB_SIZE * LOGO_DIAMETER;
  const boxHeight = Math.floor(diameter / Math.sqrt(aspect * aspect + 1));
  const boxWidth = Math.floor(boxHeight * aspect);
  const logo = await sharp(trimmed.data).resize(boxWidth, boxHeight, { fit: 'inside' }).toBuffer();
  return sharp({ create: { width: THUMB_SIZE, height: THUMB_SIZE, channels: 3, background: color } })
    .composite([{ input: logo, gravity: 'center' }])
    .webp({ quality: 85 })
    .toBuffer();
}

/**
 * Restoran profil fotoğraflarını daireye sığan küçük WebP'lere çevirir ve daireye yakışmayanları eler, en fazla `max`.
 * feast'in fotoğrafları ~140 KB'tır; 30 restoran telefonda ~4 MB eder ve bant gri dairelerle açılırdı (2026-11-28).
 * Sonuç dosya olarak saklanır (elenenler için `.skip` işareti): her fotoğraf bir kez işlenir, feast fotoğrafı
 * değişince adres de değişir. İndirilemeyen fotoğraf bu turda atlanır.
 */
export async function curateRestaurantAvatars(
  logos: readonly RestaurantLogoDTO[],
  deps: ThumbnailDeps,
  max: number,
): Promise<RestaurantLogoDTO[]> {
  const fetchImpl = deps.fetch ?? fetch;
  const curate = async (logo: RestaurantLogoDTO): Promise<RestaurantLogoDTO | null> => {
    if (!logo.logoUrl.startsWith('https://')) return null;
    const base = `showcase/${createHash('sha256').update(`${THUMB_VERSION}:${logo.logoUrl}`).digest('hex').slice(0, 32)}`;
    const relPath = `${base}.webp`;
    try {
      if (deps.exists(`${base}.skip`)) return null;
      if (!deps.exists(relPath)) {
        const res = await fetchImpl(logo.logoUrl, { signal: AbortSignal.timeout(10_000) });
        if (!res.ok) return null;
        const source = Buffer.from(await res.arrayBuffer());
        if (source.byteLength > THUMB_MAX_SOURCE_BYTES) return null;
        const avatar = await toCircleAvatar(source);
        if (!avatar) {
          await deps.write(`${base}.skip`, Buffer.alloc(0));
          return null;
        }
        await deps.write(relPath, avatar);
      }
      return { ...logo, logoUrl: deps.toUrl(relPath) };
    } catch {
      return null;
    }
  };
  const picked: RestaurantLogoDTO[] = [];
  for (let start = 0; start < logos.length && picked.length < max; start += THUMB_CONCURRENCY) {
    const batch = await Promise.all(logos.slice(start, start + THUMB_CONCURRENCY).map(curate));
    picked.push(...batch.filter((logo): logo is RestaurantLogoDTO => logo !== null));
  }
  // Hiçbiri işlenemediyse (ör. ağ yok) okuma başarısız sayılır: önbellek son iyi listeyi göstermeye devam eder.
  if (logos.length > 0 && picked.length === 0) throw Object.assign(new Error('no restaurant avatar could be prepared'), { code: 'NO_AVATARS' });
  return picked.slice(0, max);
}
