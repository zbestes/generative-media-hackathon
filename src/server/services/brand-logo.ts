import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import sharp from 'sharp';
import type { Project, ResolvedReference } from '../db/schema';
import { HttpError } from '../lib/http-error';
import { absMediaPath, isRemoteUrl, writeMedia } from '../lib/storage';

const FETCH_TIMEOUT_MS = 15_000;
const MAX_LOGO_BYTES = 10 * 1024 * 1024;
const LOGO_EDGE_PX = 1024;

/** data: URL (base64 veya yüzde kodlu) içeriğini çözer. */
function decodeDataUrl(url: string): Buffer {
  const comma = url.indexOf(',');
  if (comma < 0) throw new Error('Malformed data URL');
  const meta = url.slice(5, comma);
  const payload = url.slice(comma + 1);
  return meta.endsWith(';base64') ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
}

async function fetchLogo(url: string): Promise<Buffer> {
  if (url.startsWith('data:')) return decodeDataUrl(url);
  if (!isRemoteUrl(url)) throw new Error('Unsupported logo URL');
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Logo download failed (${res.status})`);
  const data = Buffer.from(await res.arrayBuffer());
  if (data.byteLength > MAX_LOGO_BYTES) throw new Error('Logo is too large');
  return data;
}

/**
 * feast profilindeki logoyu modele gönderilebilir bir PNG'ye çevirip media klasörüne kaydeder.
 * feast logosu SVG veya data URL olabilir; görsel modelleri ise PNG/JPEG/WebP bekler.
 * Aynı logo için dosya yeniden yazılmaz (adı URL'in özetinden gelir).
 */
export async function snapshotRestaurantLogo(project: Project): Promise<ResolvedReference> {
  const url = project.restaurant.logoUrl;
  if (!url) throw new HttpError(400, 'NO_RESTAURANT_LOGO', 'The restaurant has no logo on feast');
  const relPath = `assets/${project.id}/feast-logo-${createHash('sha1').update(url).digest('hex').slice(0, 12)}.png`;
  if (!existsSync(absMediaPath(relPath))) {
    let png: Buffer;
    try {
      png = await sharp(await fetchLogo(url), { density: 300 })
        .resize({ width: LOGO_EDGE_PX, height: LOGO_EDGE_PX, fit: 'inside', withoutEnlargement: false })
        .png()
        .toBuffer();
    } catch (err) {
      throw new HttpError(502, 'RESTAURANT_LOGO_UNAVAILABLE', `Could not read the feast logo: ${(err as Error).message}`);
    }
    await writeMedia(relPath, png);
  }
  return { type: 'asset', id: 'feast-logo', label: 'restaurant logo', description: null, media: relPath, mimeType: 'image/png' };
}
