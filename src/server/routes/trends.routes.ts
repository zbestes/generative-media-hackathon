import express from 'express';
import { manualSignalSchema } from '../../shared/trends';
import { hookTrends, upsertSignals } from '../services/trends/trends.service';

/**
 * /api/trends/... — requireAuth arkasında. Kanca kütüphanesi tüm projelerde ortaktır (herkese açık reklam verisi).
 */
export const trendsRouter = express.Router();

/** Kanca türleri, son 45 günün puanına göre güçlüden zayıfa, örnekleri ve Türkçe ekran yazısı şablonuyla. */
trendsRouter.get('/hooks', (_req, res) => {
  res.json({ hooks: hookTrends() });
});

/** Elle örnek ekler; kanca türü yoksa bir sonraki trend turunda modelle etiketlenir. */
trendsRouter.post('/signals', (req, res) => {
  const input = manualSignalSchema.parse(req.body);
  upsertSignals([
    {
      source: 'manual',
      externalId: input.url,
      url: input.url,
      caption: input.caption ?? null,
      advertiser: input.advertiser ?? null,
      country: input.country ?? null,
      format: input.format ?? null,
      lastSeenAt: new Date(),
      hookType: input.hookType ?? null,
      hookDescription: input.hookDescription ?? null,
    },
  ]);
  res.status(201).json({ ok: true });
});
