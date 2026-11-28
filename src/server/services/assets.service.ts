import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { assetKindFromMime, type MediaRef } from '../../shared/schemas';
import { db } from '../db/client';
import { assets, generations, products, type Asset, type ResolvedReference } from '../db/schema';
import { detectImageMime } from '../lib/image-type';
import { isVideoKind } from '../../shared/types';
import { HttpError, notFound } from '../lib/http-error';
import { extFromMime, mimeFromPath, normalizeMime, removeMedia, writeMedia } from '../lib/storage';
import { decodeFilename } from '../lib/upload';

/** Yüklenen dosyayı projenin içerik kütüphanesine kaydeder. */
export async function createAsset(projectId: string, file: Express.Multer.File): Promise<Asset> {
  const mimeType = normalizeMime(file.mimetype);
  const kind = assetKindFromMime(mimeType);
  if (!kind) throw new HttpError(400, 'UNSUPPORTED_FILE_TYPE', `Unsupported file type: ${file.mimetype}`);
  // Görseller /media altında servis edilir ve modele gönderilir: türü beyandan değil içerikten doğrula.
  if (kind === 'image' && detectImageMime(file.buffer) !== mimeType) {
    throw new HttpError(400, 'UNSUPPORTED_FILE_TYPE', 'File content is not a JPEG, PNG or WEBP image');
  }

  const id = randomUUID();
  const relPath = `assets/${projectId}/${id}.${extFromMime(mimeType)}`;
  await writeMedia(relPath, file.buffer);

  return db
    .insert(assets)
    .values({
      id,
      projectId,
      kind,
      name: decodeFilename(file.originalname).slice(0, 200) || `${kind}-${id.slice(0, 6)}`,
      path: relPath,
      mimeType,
      size: file.size,
    })
    .returning()
    .get();
}

export function getAsset(projectId: string, assetId: string): Asset {
  const asset = db
    .select()
    .from(assets)
    .where(and(eq(assets.id, assetId), eq(assets.projectId, projectId)))
    .get();
  if (!asset) throw notFound('Asset');
  return asset;
}

export async function deleteAsset(asset: Asset): Promise<void> {
  db.transaction(() => {
    // Bu dosyayı kaynak olarak kullanan ürünlerin bağlantısını kaldır.
    db.update(products)
      .set({ sourceImagePath: null })
      .where(and(eq(products.projectId, asset.projectId), eq(products.sourceImagePath, asset.path)))
      .run();
    db.delete(assets).where(eq(assets.id, asset.id)).run();
  });
  await removeMedia(asset.path);
}

const stripExtension = (name: string) => name.slice(0, name.length - path.extname(name).length) || name;

/**
 * Panelden gelen referansları üretim anında kullanılacak medya + etiket bilgisine çevirir.
 * Sıra birebir korunur; prompt'taki @1, @2... işaretleri bu konumlara karşılık gelir.
 */
export function resolveReferences(projectId: string, refs: MediaRef[]): ResolvedReference[] {
  return refs.map((ref) => resolveReference(projectId, ref));
}

export function resolveReference(projectId: string, ref: MediaRef): ResolvedReference {
  switch (ref.type) {
    case 'asset': {
      const asset = getAsset(projectId, ref.id);
      return {
        type: 'asset',
        id: asset.id,
        label: stripExtension(asset.name),
        description: null,
        media: asset.path,
        mimeType: asset.mimeType,
      };
    }
    case 'product': {
      const product = db
        .select()
        .from(products)
        .where(and(eq(products.id, ref.id), eq(products.projectId, projectId)))
        .get();
      if (!product) throw notFound('Product');
      const selected = product.selectedGenerationId
        ? db.select().from(generations).where(eq(generations.id, product.selectedGenerationId)).get()
        : undefined;
      // Öncelik: yüklenen kaynak fotoğraf → feast menü görseli → seçili üretim
      const selectedOutput = selected?.status === 'completed' ? selected.outputPath : null;
      const media = product.sourceImagePath ?? product.feastImageUrl ?? selectedOutput ?? null;
      const mimeType = !media ? null : media === selectedOutput ? (selected?.mimeType ?? null) : guessImageMime(media);
      // Görseli olmayan ürün de eklenebilir: ad ve açıklaması prompt'a metin olarak girer.
      return {
        type: 'product',
        id: product.id,
        label: product.name,
        description: product.description,
        media,
        mimeType,
      };
    }
    case 'generation': {
      const gen = db
        .select()
        .from(generations)
        .where(and(eq(generations.id, ref.id), eq(generations.projectId, projectId)))
        .get();
      if (!gen) throw notFound('Generation');
      if (gen.status !== 'completed' || !gen.outputPath) {
        throw new HttpError(409, 'GENERATION_NOT_READY', 'Referenced generation is not completed yet');
      }
      return {
        type: 'generation',
        id: gen.id,
        label: isVideoKind(gen.kind) ? 'generated video' : 'generated image',
        description: null,
        media: gen.remoteUrl ?? gen.outputPath,
        mimeType: gen.mimeType,
      };
    }
  }
}

function guessImageMime(media: string): string {
  const mime = mimeFromPath(media);
  return mime === 'application/octet-stream' ? 'image/jpeg' : mime;
}
