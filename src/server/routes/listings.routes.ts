import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { createListingSchema, updateListingStatusSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { listings } from '../db/schema';
import { randomToken, safeEqual, sha256 } from '../lib/crypto';
import { HttpError, notFound } from '../lib/http-error';
import { listingCreateLimiter, listingManageLimiter } from '../middleware/rate-limit';
import { toListingDTO } from '../services/dto';

/**
 * Restoran sahipleri hesap açmadan ilan verir. İlanı kapatıp açabilmeleri için
 * oluşturma anında tek seferlik bir yönetim token'ı döner (DB'de yalnızca hash'i tutulur).
 */
export const listingsRouter = express.Router();

listingsRouter.get('/', (req, res) => {
  const rows = db
    .select()
    .from(listings)
    .where(eq(listings.status, 'open'))
    .orderBy(desc(listings.createdAt))
    .all();
  res.json({ listings: rows.map((row) => toListingDTO(row, Boolean(req.userId))) });
});

listingsRouter.get('/:id', (req, res) => {
  const listing = db.select().from(listings).where(eq(listings.id, req.params.id)).get();
  if (!listing) throw notFound('Listing');
  res.json({ listing: toListingDTO(listing, Boolean(req.userId)) });
});

listingsRouter.post('/', listingCreateLimiter, (req, res) => {
  const input = createListingSchema.parse(req.body);
  const manageToken = randomToken();
  const listing = db
    .insert(listings)
    .values({
      ...input,
      phone: input.phone || null,
      budget: input.budget || null,
      manageTokenHash: sha256(manageToken),
    })
    .returning()
    .get();
  res.status(201).json({ listing: toListingDTO(listing, true), manageToken });
});

listingsRouter.patch('/:id/status', listingManageLimiter, (req, res) => {
  const input = updateListingStatusSchema.parse(req.body);
  // Hız limiti middleware'i araya girince Express param tipleri genişliyor; yolu biliyoruz.
  const { id } = req.params as { id: string };
  const listing = db.select().from(listings).where(eq(listings.id, id)).get();
  if (!listing || !safeEqual(sha256(input.token), listing.manageTokenHash)) {
    throw new HttpError(403, 'INVALID_MANAGE_TOKEN', 'Invalid listing management token');
  }
  const updated = db
    .update(listings)
    .set({ status: input.status })
    .where(eq(listings.id, listing.id))
    .returning()
    .get();
  res.json({ listing: toListingDTO(updated, true) });
});
