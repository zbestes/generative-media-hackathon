import { mkdir, rm, writeFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { paths } from '../config/env';

/**
 * Tüm medya DATA_DIR/media altında tutulur ve /media/<relPath> olarak servis edilir:
 *   uploads/<projectId>/...      kullanıcının yüklediği kaynak fotoğraflar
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
};

const EXT_TO_MIME = Object.fromEntries(Object.entries(MIME_TO_EXT).map(([mime, ext]) => [ext, mime]));

export function ensureStorageDirs(): void {
  mkdirSync(path.join(paths.mediaDir, 'uploads'), { recursive: true });
  mkdirSync(path.join(paths.mediaDir, 'generated'), { recursive: true });
}

export function extFromMime(mime: string): string {
  return MIME_TO_EXT[mime.split(';')[0].trim().toLowerCase()] ?? 'bin';
}

export function mimeFromPath(filePath: string): string {
  const ext = path.extname(filePath).slice(1).toLowerCase();
  return EXT_TO_MIME[ext === 'jpeg' ? 'jpg' : ext] ?? 'application/octet-stream';
}

export function absMediaPath(relPath: string): string {
  const abs = path.resolve(paths.mediaDir, relPath);
  if (!abs.startsWith(paths.mediaDir)) throw new Error('Invalid media path');
  return abs;
}

export function mediaUrl(relPath: string | null | undefined): string | null {
  return relPath ? `/media/${relPath.split(path.sep).join('/')}` : null;
}

export async function writeMedia(relPath: string, data: Buffer | string): Promise<void> {
  const abs = absMediaPath(relPath);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, data);
}

export async function removeMedia(relPath: string | null | undefined): Promise<void> {
  if (!relPath) return;
  await rm(absMediaPath(relPath), { force: true, recursive: true });
}

/** Uzak bir URL'i (ör. fal CDN) media klasörüne indirir. `relBase` uzantısız yoldur. */
export async function downloadToMedia(
  url: string,
  relBase: string,
): Promise<{ relPath: string; mimeType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Media download failed (${res.status}) for ${url}`);
  const headerMime = res.headers.get('content-type') ?? '';
  const urlExt = path.extname(new URL(url).pathname).slice(1).toLowerCase();
  const mimeType =
    headerMime && !headerMime.startsWith('application/octet-stream')
      ? headerMime.split(';')[0].trim()
      : (EXT_TO_MIME[urlExt] ?? 'application/octet-stream');
  const relPath = `${relBase}.${extFromMime(mimeType) === 'bin' && urlExt ? urlExt : extFromMime(mimeType)}`;
  await writeMedia(relPath, Buffer.from(await res.arrayBuffer()));
  return { relPath, mimeType };
}
