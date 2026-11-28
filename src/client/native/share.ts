import { FileTransfer } from '@capacitor/file-transfer';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { apiOrigin } from './platform';
import { sessionHeaders } from './session';

/** Paylaşım sayfasının dosya türünü tanıması için uzantı (iOS türü uzantıdan çıkarır). */
const EXTENSIONS: Record<string, string> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/svg+xml': 'svg',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

export interface ShareableGeneration {
  id: string;
  mimeType: string | null;
}

/**
 * Üretilen görseli/videoyu oturumla indirip iOS paylaşım sayfasını açar (Fotoğraflara kaydet, Instagram, AirDrop).
 * WKWebView `<a download>` desteklemez; dosya önbellek klasörüne iner ve sistem silebilir.
 */
export async function shareGeneration(generation: ShareableGeneration): Promise<void> {
  const extension = EXTENSIONS[generation.mimeType ?? ''] ?? 'bin';
  const { uri } = await Filesystem.getUri({ directory: Directory.Cache, path: `feast-lens-${generation.id}.${extension}` });
  await FileTransfer.downloadFile({
    url: `${apiOrigin}/api/generations/${generation.id}/download`,
    path: uri,
    headers: sessionHeaders(),
  });
  await Share.share({ files: [uri] });
}

/** Bir bağlantıyı iOS paylaşım sayfasıyla paylaşır. */
export async function shareUrl(url: string): Promise<void> {
  await Share.share({ url });
}
