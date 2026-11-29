import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { paths } from '../config/env';
import { absMediaPath } from './storage';

/**
 * Izgaralar (içerik merkezi, içerik paneli) için küçük WebP önizlemeler.
 * fal çıktıları ve yüklenen fotoğraflar birkaç MB / binlerce piksel olabilir; küçük karolarda
 * orijinali göstermek tarayıcıyı her hover'da büyük görseli yeniden çözmeye zorlar (takılma).
 * Önizleme ilk istekte üretilir ve DATA_DIR/thumbs altında saklanır; orijinal değişirse yenilenir.
 */

/** DPR 2 ekranda ~320 CSS px genişliğe kadar keskin kalır. */
export const THUMB_SIZE = 640;
const RASTER_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

const inFlight = new Map<string, Promise<string>>();

function thumbPath(relPath: string): string {
  const abs = path.resolve(paths.thumbsDir, `${relPath}.webp`);
  if (!abs.startsWith(paths.thumbsDir + path.sep)) throw new Error('Invalid media path');
  return abs;
}

/** Önizlemesi üretilebilen bir görsel mi? (SVG, video ve ses olduğu gibi servis edilir.) */
export function isThumbnailable(relPath: string): boolean {
  return RASTER_EXTS.has(path.extname(relPath).slice(1).toLowerCase());
}

/**
 * media klasörüne relatif yoldaki görselin önizleme dosyasını döner (gerekirse üretir).
 * Kaynak yoksa null. Geçersiz yol (klasör dışı) hata fırlatır.
 */
export async function thumbnailFor(relPath: string): Promise<string | null> {
  const source = absMediaPath(relPath);
  const target = thumbPath(relPath);

  const sourceStat = await stat(source).catch(() => null);
  if (!sourceStat?.isFile()) return null;
  const targetStat = await stat(target).catch(() => null);
  if (targetStat && targetStat.mtimeMs >= sourceStat.mtimeMs) return target;

  // Aynı görsel için eşzamanlı istekler tek bir üretimi bekler.
  let job = inFlight.get(target);
  if (!job) {
    job = (async () => {
      await mkdir(path.dirname(target), { recursive: true });
      const tmp = `${target}.${process.pid}.tmp`;
      try {
        await sharp(source, { failOn: 'none', animated: false })
          .rotate()
          .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 78 })
          .toFile(tmp);
        await rename(tmp, target);
      } catch (err) {
        await rm(tmp, { force: true });
        throw err;
      }
      return target;
    })().finally(() => inFlight.delete(target));
    inFlight.set(target, job);
  }
  return job;
}

/** Orijinal silinince önizlemesini de sil. */
export async function removeThumbnail(relPath: string): Promise<void> {
  await rm(thumbPath(relPath), { force: true, recursive: true });
}
