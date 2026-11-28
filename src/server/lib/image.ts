import sharp from 'sharp';
import { HttpError } from './http-error';

/**
 * feast yükleme kuralları (feast-api.md, "Uploads"):
 *  - yalnızca WebP (JPEG/PNG/HEIC önce dönüştürülmeli)
 *  - dosya başına en fazla 2 MB
 *  - önerilen: uzun kenar ~1200 px, kalite 80–85
 * feast bunları şu an denetlemiyor ama ileride reddedebilir; bu yüzden istemci tarafında uygulanır.
 */
export const FEAST_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const LONG_EDGE_PX = 1200;
const QUALITY_STEPS = [82, 72, 62, 50];

/** Herhangi bir görseli (PNG, JPEG, WebP, SVG…) feast'e uygun WebP'ye çevirir. */
export async function toFeastWebp(input: Buffer | string): Promise<Buffer> {
  const base = sharp(input, { failOn: 'error' })
    .rotate() // EXIF yönünü uygula
    .resize({ width: LONG_EDGE_PX, height: LONG_EDGE_PX, fit: 'inside', withoutEnlargement: true });

  for (const quality of QUALITY_STEPS) {
    const webp = await base.clone().webp({ quality }).toBuffer();
    if (webp.length <= FEAST_MAX_IMAGE_BYTES) return webp;
  }
  throw new HttpError(422, 'FEAST_IMAGE_TOO_LARGE', 'Image could not be compressed under 2 MB for feast');
}
