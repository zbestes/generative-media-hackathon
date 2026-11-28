import { mkdir, rm, writeFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { paths } from '../config/env';

/**
 * Tüm medya DATA_DIR/media altında tutulur ve /media/<relPath> olarak servis edilir:
 *   assets/<projectId>/...       içerik kütüphanesine yüklenen dosyalar (ürün kaynak fotoğrafları dahil)
 *   generated/<projectId>/...    fal çıktıları
 */

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/webm': 'weba',
};

/** Tarayıcıların farklı bildirdiği eşdeğer MIME tipleri */
const MIME_ALIASES: Record<string, string> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/x-m4a': 'audio/mp4',
};

const EXT_TO_MIME = Object.fromEntries(Object.entries(MIME_TO_EXT).map(([mime, ext]) => [ext, mime]));

export function normalizeMime(mime: string): string {
  const base = mime.split(';')[0].trim().toLowerCase();
  return MIME_ALIASES[base] ?? base;
}

export function ensureStorageDirs(): void {
  mkdirSync(path.join(paths.mediaDir, 'assets'), { recursive: true });
  mkdirSync(path.join(paths.mediaDir, 'generated'), { recursive: true });
}

export const isRemoteUrl = (value: string) => /^https?:\/\//i.test(value);

export function extFromMime(mime: string): string {
  return MIME_TO_EXT[normalizeMime(mime)] ?? 'bin';
}

export function mimeFromPath(filePath: string): string {
  const pathname = isRemoteUrl(filePath) ? new URL(filePath).pathname : filePath;
  const ext = path.extname(pathname).slice(1).toLowerCase();
  return EXT_TO_MIME[ext === 'jpeg' ? 'jpg' : ext] ?? 'application/octet-stream';
}

export function absMediaPath(relPath: string): string {
  const abs = path.resolve(paths.mediaDir, relPath);
  if (abs !== paths.mediaDir && !abs.startsWith(paths.mediaDir + path.sep)) throw new Error('Invalid media path');
  return abs;
}

/** media klasörüne relatif yolu (veya zaten uzak bir URL'i) istemcinin kullanacağı URL'e çevirir. */
export function mediaUrl(relPath: string | null | undefined): string | null {
  if (!relPath) return null;
  if (isRemoteUrl(relPath)) return relPath;
  return `/media/${relPath.split(path.sep).join('/')}`;
}

export async function writeMedia(relPath: string, data: Buffer | string): Promise<void> {
  const abs = absMediaPath(relPath);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, data);
}

export async function removeMedia(relPath: string | null | undefined): Promise<void> {
  if (!relPath) return;
  await rm(absMediaPath(relPath), { force: true, recursive: true });
  // Önizleme önbelleği (lib/thumbnail.ts) — döngüsel importtan kaçınmak için yol burada kurulur.
  await rm(path.join(paths.thumbsDir, `${relPath}.webp`), { force: true, recursive: true });
}

const DOWNLOAD_TIMEOUT_MS = 120_000;
/** fal çıktıları için üst sınır (4K kısa video bunun çok altındadır). */
const MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024;

/** Uzak bir URL'i (ör. fal CDN) media klasörüne indirir. `relBase` uzantısız yoldur. */
export async function downloadToMedia(
  url: string,
  relBase: string,
): Promise<{ relPath: string; mimeType: string }> {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Media download failed (${res.status})`);
  if (Number(res.headers.get('content-length') ?? 0) > MAX_DOWNLOAD_BYTES) throw new Error('Media download is too large');
  const headerMime = res.headers.get('content-type') ?? '';
  const urlExt = path.extname(new URL(url).pathname).slice(1).toLowerCase();
  const mimeType =
    headerMime && !headerMime.startsWith('application/octet-stream')
      ? headerMime.split(';')[0].trim()
      : (EXT_TO_MIME[urlExt] ?? 'application/octet-stream');
  const relPath = `${relBase}.${extFromMime(mimeType) === 'bin' && urlExt ? urlExt : extFromMime(mimeType)}`;
  const data = Buffer.from(await res.arrayBuffer());
  if (data.byteLength > MAX_DOWNLOAD_BYTES) throw new Error('Media download is too large');
  await writeMedia(relPath, data);
  return { relPath, mimeType };
}
