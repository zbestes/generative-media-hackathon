// iOS uygulama simgesi, açılış ekranı ve web logosunu resources/brand/lens-sticker.png'den üretir.
// Çalıştırma: npm run ios:assets
// Kaynak: tasarımcının verdiği "feast. Lens" çıkartması (saydam zeminli, kırpılmış). Logo yeniden çizilmez.
// Simge: tek boyutlu 1024 px açık / koyu / renklendirilmiş (iOS 18+ görünümleri, Xcode 14+ tek boyut kataloğu).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = path.resolve(import.meta.dirname, '..');
const sticker = path.join(root, 'resources/brand/lens-sticker.png');
const catalog = path.join(root, 'ios/App/App/Assets.xcassets');

const WHITE = '#ffffff';
const NIGHT = '#13131a';

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** Çıkartmayı `width` genişliğe ölçekleyip `size` boyutlu düz bir zeminin ortasına koyar. */
async function composeIcon(background, { grayscale = false } = {}) {
  let art = sharp(sticker).resize({ width: 820 });
  if (grayscale) art = art.grayscale();
  return sharp({ create: { width: 1024, height: 1024, channels: 3, background } })
    .composite([{ input: await art.png().toBuffer(), gravity: 'center' }])
    .png();
}

// --- Uygulama simgesi --------------------------------------------------------
// Açık: beyaz zemin (çıkartmanın verildiği hali). Koyu: feast gece zemini. Renklendirilmiş: iOS'un
// renklendirmesi için gri tonlu çıkartma, siyah zemin. Simge saydam olamaz (App Store reddeder).
const iconDir = path.join(catalog, 'AppIcon.appiconset');
const variants = [
  { file: 'AppIcon-1024.png', background: WHITE },
  { file: 'AppIcon-1024-dark.png', background: NIGHT, appearance: 'dark' },
  { file: 'AppIcon-1024-tinted.png', background: '#000000', appearance: 'tinted', grayscale: true },
];
for (const { file, background, grayscale } of variants) {
  await (await composeIcon(background, { grayscale })).toFile(path.join(iconDir, file));
}
writeJson(path.join(iconDir, 'Contents.json'), {
  images: variants.map(({ file, appearance }) => ({
    filename: file,
    idiom: 'universal',
    platform: 'ios',
    size: '1024x1024',
    ...(appearance && { appearances: [{ appearance: 'luminosity', value: appearance }] }),
  })),
  info: { author: 'xcode', version: 1 },
});

// Web: ana ekrana ekle simgesi ve sitedeki logo (h-12 = 48 px; 240 px yükseklik 5x yoğunlukta keskin kalır).
await sharp(path.join(iconDir, 'AppIcon-1024.png')).resize(180, 180).toFile(path.join(root, 'public/apple-touch-icon.png'));
await sharp(sticker).resize({ height: 240 }).png().toFile(path.join(root, 'src/client/assets/brand/feast-lens.png'));

// --- Açılış ekranı -------------------------------------------------------------
// Çıkartma 260 pt genişlikte; storyboard onu SplashBackground (gece) zemininde ortalar.
const splashDir = path.join(catalog, 'Splash.imageset');
mkdirSync(splashDir, { recursive: true });
const { width, height } = await sharp(sticker).metadata();
const splashPt = { width: 260, height: Math.round((260 * height) / width) };
for (const scale of [1, 2, 3]) {
  await sharp(sticker)
    .resize(splashPt.width * scale, splashPt.height * scale)
    .png()
    .toFile(path.join(splashDir, `splash@${scale}x.png`));
}
writeJson(path.join(splashDir, 'Contents.json'), {
  images: [1, 2, 3].map((scale) => ({ filename: `splash@${scale}x.png`, idiom: 'universal', scale: `${scale}x` })),
  info: { author: 'xcode', version: 1 },
});

const colorDir = path.join(catalog, 'SplashBackground.colorset');
mkdirSync(colorDir, { recursive: true });
const night = { 'color-space': 'srgb', components: { red: '0x13', green: '0x13', blue: '0x1A', alpha: '1.000' } };
writeJson(path.join(colorDir, 'Contents.json'), {
  colors: [
    { idiom: 'universal', color: night },
    { idiom: 'universal', appearances: [{ appearance: 'luminosity', value: 'dark' }], color: night },
  ],
  info: { author: 'xcode', version: 1 },
});

console.log(`iOS assets written (splash ${splashPt.width}x${splashPt.height} pt)`);
