import express from 'express';
import { desc, isNotNull } from 'drizzle-orm';
import type { DishImageDTO, RestaurantLogoDTO } from '../../shared/types';
import { env, feastMode } from '../config/env';
import { db } from '../db/client';
import { products, projects } from '../db/schema';
import { existsSync } from 'node:fs';
import { absMediaPath, mediaUrl, writeMedia } from '../lib/storage';
import { createFeastClient } from '../services/feast';
import {
  createShowcaseCache,
  loadPublicRestaurantLogos,
  loadShowcase,
  pickDishImages,
  curateRestaurantAvatars,
  pickRestaurantLogos,
} from '../services/showcase';

/** Ana sayfadaki kayan bant için en fazla bu kadar restoran döner. */
const MAX_LOGOS = 30;
/** Daireye yakışmayanlar elendikten sonra MAX_LOGOS kalsın diye feast'ten bu kadar aday okunur. */
const MAX_LOGO_CANDIDATES = 100;
/** Tekilleştirmeden önce bakılan en yeni proje sayısı (sorguyu sınırlı tutar). */
const MAX_PROJECTS_SCANNED = 200;
/** Tema kartları ve kahraman için en fazla bu kadar yemek görseli döner. */
const MAX_DISH_IMAGES = 24;
/** Tekilleştirmeden önce bakılan en yeni ürün sayısı (sorguyu sınırlı tutar). */
const MAX_PRODUCTS_SCANNED = 400;
/** feast vitrin okuması bir saat geçerlidir; başarısız okuma beş dakika sonra yeniden denenir. */
const SHOWCASE_TTL_MS = 60 * 60 * 1000;
const SHOWCASE_RETRY_MS = 5 * 60 * 1000;
/** Mock feast'in gömülü örnek logoları yalnızca mock modda gösterilir. */
const ALLOW_EMBEDDED_LOGOS = feastMode === 'mock';

/**
 * FEAST_SHOWCASE_API_KEY tanımlıysa vitrin önce o feast hesabının restoranlarından ve menülerinden gelir
 * (feast'te restoranları listeleyen herkese açık bir uç nokta yok; her liste bir hesap anahtarıyla okunur).
 */
const showcaseCache = env.FEAST_SHOWCASE_API_KEY
  ? createShowcaseCache(() => loadShowcase(createFeastClient(env.FEAST_SHOWCASE_API_KEY!), MAX_DISH_IMAGES, ALLOW_EMBEDDED_LOGOS), {
      ttlMs: SHOWCASE_TTL_MS,
      retryMs: SHOWCASE_RETRY_MS,
      // Yalnızca hata kodu loglanır; feast'in yanıt metni ve anahtar loglara yazılmaz.
      onError: (error) => console.warn('[showcase] feast read failed', (error as { code?: string }).code ?? 'UNKNOWN'),
    })
  : null;

/** feast'teki gerçek restoranların profil fotoğrafları (herkese açık uç, anahtarsız). Aynı önbellek kuralları. */
const publicRestaurantsCache =
  env.FEAST_SHOWCASE_POINTS.length > 0
    ? createShowcaseCache(
        async () => ({
          logos: await curateRestaurantAvatars(
            await loadPublicRestaurantLogos({ baseUrl: env.FEAST_PUBLIC_BASE_URL, points: env.FEAST_SHOWCASE_POINTS }, MAX_LOGO_CANDIDATES),
            { exists: (relPath) => existsSync(absMediaPath(relPath)), write: writeMedia, toUrl: (relPath) => mediaUrl(relPath)! },
            MAX_LOGOS,
          ),
          dishes: [],
        }),
        {
          ttlMs: SHOWCASE_TTL_MS,
          retryMs: SHOWCASE_RETRY_MS,
          onError: (error) => console.warn('[showcase] feast public restaurants failed', (error as { code?: string }).code ?? 'UNKNOWN'),
        },
      )
    : null;

/**
 * Herkese açık vitrin verisi. Yalnızca ad ve görsel adresi dışarı verilir (anahtar, sahip, adres vb. hiçbir alan
 * dönmez). Restoran sırası: feast'teki gerçek restoranlar, feast vitrin hesabı, bu uygulamada bağlanmış projeler.
 */
export const showcaseRouter = express.Router();

showcaseRouter.get('/restaurant-logos', async (_req, res) => {
  const [publicRestaurants, showcase] = await Promise.all([publicRestaurantsCache?.get(), showcaseCache?.get()]);
  const rows = db
    .select({ restaurant: projects.restaurant })
    .from(projects)
    .orderBy(desc(projects.createdAt))
    .limit(MAX_PROJECTS_SCANNED)
    .all();
  const fromProjects = pickRestaurantLogos(
    rows.map(({ restaurant }) => restaurant),
    MAX_LOGOS,
    ALLOW_EMBEDDED_LOGOS,
  );
  const logos: RestaurantLogoDTO[] = uniqueBy(
    [...(publicRestaurants?.logos ?? []), ...(showcase?.logos ?? []), ...fromProjects],
    (logo) => logo.logoUrl,
  ).slice(
    0,
    MAX_LOGOS,
  );
  res.json({ logos });
});

/**
 * feast menülerinden gelen ürün görselleri (yalnızca ad ve görsel adresi).
 * Vitrin görselleri üretilmez: hepsi feast-api'nin ürün için döndürdüğü görseldir.
 */
showcaseRouter.get('/dish-images', async (_req, res) => {
  const showcase = await showcaseCache?.get();
  const rows = db
    .select({ name: products.name, feastImageUrl: products.feastImageUrl })
    .from(products)
    .where(isNotNull(products.feastImageUrl))
    .orderBy(desc(products.createdAt))
    .limit(MAX_PRODUCTS_SCANNED)
    .all();
  const dishes: DishImageDTO[] = uniqueBy(
    [...(showcase?.dishes ?? []), ...pickDishImages(rows, MAX_DISH_IMAGES)],
    (dish) => dish.imageUrl,
  ).slice(0, MAX_DISH_IMAGES);
  res.json({ dishes });
});

function uniqueBy<T>(items: readonly T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(key(item)) && Boolean(seen.add(key(item))));
}
