import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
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

/** Şeffaf zeminli ve çoğunlukla açık renkli (beyaz) logolar koyu zemine, diğerleri beyaza oturtulur. */
const LIGHT_LOGO_LUMINANCE = 200;
const DARK_BACKGROUND = { r: 34, g: 34, b: 34 };
const WHITE_BACKGROUND = { r: 255, g: 255, b: 255 };
const LOGO_MARGIN_RATIO = 0.12;

async function logoBackground(input: Buffer) {
  const { data, info } = await sharp(input, { density: 300 })
    .resize({ width: 256, height: 256, fit: 'inside' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let opaque = 0;
  let transparent = 0;
  let luminance = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 3] >= 128) {
      opaque += 1;
      luminance += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    } else {
      transparent += 1;
    }
  }
  const hasTransparency = transparent > (opaque + transparent) * 0.02;
  return hasTransparency && opaque > 0 && luminance / opaque > LIGHT_LOGO_LUMINANCE ? DARK_BACKGROUND : WHITE_BACKGROUND;
}

/**
 * Logoyu düzenleme modellerinin aynen kopyalayabileceği hale getirir (fal ajanının önerisi):
 * şeffaflık düz ve logoyla zıt bir zemine oturtulur (modeller şeffaf PNG'yi siyaha/griye düzleştiriyor),
 * kenarlardaki boşluk kırpılır, çevresine küçük bir pay eklenir ve en fazla 1024 px PNG yapılır.
 */
export async function normalizeLogo(input: Buffer): Promise<Buffer> {
  const background = await logoBackground(input);
  const flat = await sharp(input, { density: 300 }).flatten({ background }).png().toBuffer();
  // Tek renkli görselde kırpılacak bir şey yok; sharp hata verirse kırpmadan devam edilir.
  const trimmed = await sharp(flat)
    .trim({ background, threshold: 12 })
    .png()
    .toBuffer({ resolveWithObject: true })
    .catch(() => sharp(flat).png().toBuffer({ resolveWithObject: true }));
  const margin = Math.max(8, Math.round(Math.max(trimmed.info.width, trimmed.info.height) * LOGO_MARGIN_RATIO));
  const padded = await sharp(trimmed.data)
    .extend({ top: margin, bottom: margin, left: margin, right: margin, background })
    .png()
    .toBuffer();
  return sharp(padded).resize({ width: LOGO_EDGE_PX, height: LOGO_EDGE_PX, fit: 'inside' }).png().toBuffer();
}

/**
 * feast profilindeki logoyu modele gönderilebilir, hazırlanmış bir PNG'ye çevirip media klasörüne kaydeder.
 * feast logosu SVG veya data URL olabilir; görsel modelleri ise PNG/JPEG/WebP bekler.
 * Aynı logo için dosya yeniden yazılmaz (adı URL'in özetinden gelir).
 */
export async function snapshotRestaurantLogo(project: Project): Promise<ResolvedReference> {
  const url = project.restaurant.logoUrl;
  if (!url) throw new HttpError(400, 'NO_RESTAURANT_LOGO', 'The restaurant has no logo on feast');
  const relPath = `assets/${project.id}/feast-logo-v2-${createHash('sha1').update(url).digest('hex').slice(0, 12)}.png`;
  if (!existsSync(absMediaPath(relPath))) {
    let png: Buffer;
    try {
      png = await normalizeLogo(await fetchLogo(url));
    } catch (err) {
      throw new HttpError(502, 'RESTAURANT_LOGO_UNAVAILABLE', `Could not read the feast logo: ${(err as Error).message}`);
    }
    await writeMedia(relPath, png);
  }
  return { type: 'asset', id: 'feast-logo', label: 'restaurant logo', description: null, media: relPath, mimeType: 'image/png' };
}

/**
 * Yüklenen logo görselini (asset) aynı şekilde hazırlar; sonuç ayrı bir dosyadır, orijinal değişmez.
 * Hazırlanamazsa (bozuk dosya vb.) orijinal referans olduğu gibi kullanılır.
 */
export async function prepareLogoReference(projectId: string, ref: ResolvedReference): Promise<ResolvedReference> {
  if (!ref.media || isRemoteUrl(ref.media) || !existsSync(absMediaPath(ref.media))) return ref;
  const source = await readFile(absMediaPath(ref.media));
  const relPath = `assets/${projectId}/logo-${createHash('sha1').update(source).digest('hex').slice(0, 12)}.png`;
  if (!existsSync(absMediaPath(relPath))) {
    try {
      await writeMedia(relPath, await normalizeLogo(source));
    } catch {
      return ref;
    }
  }
  return { ...ref, media: relPath, mimeType: 'image/png' };
}
