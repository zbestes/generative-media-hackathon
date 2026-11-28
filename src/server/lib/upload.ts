import multer from 'multer';
import { MAX_ASSETS_PER_UPLOAD, MAX_ASSET_BYTES, assetKindFromMime, type AssetKind } from '../../shared/schemas';
import { HttpError } from './http-error';

/** Belirtilen türlerdeki dosyaları belleğe alan multer middleware'i üretir. */
export function createUpload(allowed: readonly AssetKind[]) {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_ASSET_BYTES, files: MAX_ASSETS_PER_UPLOAD },
    fileFilter: (_req, file, cb) => {
      const kind = assetKindFromMime(file.mimetype);
      if (kind && allowed.includes(kind)) cb(null, true);
      else cb(new HttpError(400, 'UNSUPPORTED_FILE_TYPE', `Unsupported file type: ${file.mimetype}`));
    },
  });
}

/**
 * Busboy dosya adlarını latin1 olarak çözer; UTF-8 adları (ör. "künefe.jpg") düzeltir.
 */
export function decodeFilename(name: string): string {
  if (!/[\u0080-ÿ]/.test(name)) return name;
  const decoded = Buffer.from(name, 'latin1').toString('utf8');
  return decoded.includes('�') ? name : decoded;
}
