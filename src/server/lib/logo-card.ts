import sharp from 'sharp';

/**
 * Bitiş kartı olarak logo: video boyutunda, marka renginde yarı saydam zemin ve ortada logo (en fazla genişliğin
 * %50'si, yüksekliğin %22'si). lib/video-finish.ts metin yerine bu PNG'yi bindirir.
 */
export async function renderLogoCard(width: number, height: number, logoPath: string, color: string | null | undefined): Promise<Buffer> {
  const hex = color && /^#[0-9a-f]{6}$/i.test(color) ? color : '#111111';
  const background = {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
    alpha: 0.92,
  };
  const logo = await sharp(logoPath)
    .resize({ width: Math.round(width * 0.5), height: Math.round(height * 0.22), fit: 'inside', withoutEnlargement: false })
    .png()
    .toBuffer();
  return sharp({ create: { width, height, channels: 4, background } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toBuffer();
}
