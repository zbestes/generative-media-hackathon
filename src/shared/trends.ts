import { z } from 'zod';
import { HOOK_FORMATS, HOOK_TYPES } from './hooks';

/**
 * Elle örnek ekleme (POST /api/trends/signals): ekipten biri Türkiye'de işe yarayan bir gönderi ya da reklam
 * bulduğunda bağlantısını ve kısa tarifini ekler. Kanca türü verilmezse trend hattı onu modelle etiketler.
 * Rakip videosu yüklenmez; yalnızca bağlantı ve tarif saklanır.
 */
export const manualSignalSchema = z.object({
  url: z.url({ protocol: /^https?$/ }).max(2000),
  caption: z.string().trim().max(2000).optional(),
  advertiser: z.string().trim().max(200).optional(),
  country: z.string().trim().length(2).toUpperCase().optional(),
  format: z.enum(HOOK_FORMATS).optional(),
  hookType: z.enum(HOOK_TYPES).optional(),
  hookDescription: z.string().trim().max(400).optional(),
});
export type ManualSignalInput = z.infer<typeof manualSignalSchema>;
