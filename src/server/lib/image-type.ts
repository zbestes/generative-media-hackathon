/**
 * Yüklenen dosyanın türünü içeriğinden (magic bytes) belirler.
 * İstemcinin gönderdiği Content-Type ve dosya uzantısı güvenilir değildir.
 */
export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function startsWith(data: Uint8Array, bytes: number[], offset = 0): boolean {
  return bytes.every((byte, index) => data[offset + index] === byte);
}

export function detectImageMime(data: Uint8Array): ImageMime | null {
  if (startsWith(data, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(data, PNG_SIGNATURE)) return 'image/png';
  // WEBP: "RIFF" <4 bayt boyut> "WEBP"
  if (startsWith(data, [0x52, 0x49, 0x46, 0x46]) && startsWith(data, [0x57, 0x45, 0x42, 0x50], 8)) return 'image/webp';
  return null;
}
