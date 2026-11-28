import express from 'express';
import { desc } from 'drizzle-orm';
import type { RestaurantLogoDTO } from '../../shared/types';
import { db } from '../db/client';
import { projects } from '../db/schema';

/** Ana sayfadaki kayan bant için en fazla bu kadar logo döner. */
const MAX_LOGOS = 24;
/** Tekilleştirmeden önce bakılan en yeni proje sayısı (sorguyu sınırlı tutar). */
const MAX_PROJECTS_SCANNED = 200;

/**
 * Herkese açık vitrin verisi. feast-api'den gelen restoran logoları proje bağlanırken
 * `projects.restaurant` içine kaydedilir; burada yalnızca ad ve logo dışarı verilir
 * (anahtar, sahip, adres vb. hiçbir alan dönmez).
 */
export const showcaseRouter = express.Router();

/** Yalnızca https görselleri ve (mock feast'in ürettiği) gömülü görseller kabul edilir. */
function isDisplayableLogo(url: string | null): url is string {
  return Boolean(url) && (url!.startsWith('https://') || url!.startsWith('data:image/'));
}

showcaseRouter.get('/restaurant-logos', (_req, res) => {
  const rows = db
    .select({ restaurant: projects.restaurant })
    .from(projects)
    .orderBy(desc(projects.createdAt))
    .limit(MAX_PROJECTS_SCANNED)
    .all();

  const seen = new Set<string>();
  const logos: RestaurantLogoDTO[] = [];
  for (const { restaurant } of rows) {
    if (logos.length >= MAX_LOGOS) break;
    if (!isDisplayableLogo(restaurant.logoUrl) || seen.has(restaurant.id)) continue;
    seen.add(restaurant.id);
    logos.push({ name: restaurant.name, logoUrl: restaurant.logoUrl });
  }
  res.json({ logos });
});
