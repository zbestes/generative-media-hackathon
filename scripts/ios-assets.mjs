// iOS uygulama simgesi ve açılış ekranı görsellerini resources/brand/mark.html'den üretir.
// Çalıştırma: npm run ios:assets  (Google Chrome gerekir; yolu CHROME_PATH ile değiştirilebilir)
// Simge: tek boyutlu 1024 px açık / koyu / renklendirilmiş (iOS 18+ görünümleri, Xcode 14+ tek boyut kataloğu).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = path.resolve(import.meta.dirname, '..');
const markUrl = pathToFileURL(path.join(root, 'resources/brand/mark.html')).href;
const catalog = path.join(root, 'ios/App/App/Assets.xcassets');
const work = mkdtempSync(path.join(tmpdir(), 'feast-lens-assets-'));

/** mark.html'i verilen sorguyla başsız Chrome'da çizer ve PNG yolunu döndürür. */
function render(name, query, width, height, scale = 1) {
  const out = path.join(work, `${name}.png`);
  execFileSync(chrome, [
    '--headless=new',
    '--hide-scrollbars',
    '--allow-file-access-from-files',
    '--default-background-color=00000000',
    `--force-device-scale-factor=${scale}`,
    `--window-size=${width},${height}`,
    '--virtual-time-budget=3000',
    `--screenshot=${out}`,
    `${markUrl}?${query}`,
  ], { stdio: 'ignore' });
  return out;
}

function writeJson(file, value) {
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

// --- Uygulama simgesi --------------------------------------------------------
const iconDir = path.join(catalog, 'AppIcon.appiconset');
const variants = [
  { variant: 'light', file: 'AppIcon-1024.png' },
  { variant: 'dark', file: 'AppIcon-1024-dark.png', appearance: 'dark' },
  { variant: 'tinted', file: 'AppIcon-1024-tinted.png', appearance: 'tinted' },
];
for (const { variant, file } of variants) {
  // Simge saydam olamaz (App Store reddeder): alfa kanalı atılır.
  await sharp(render(`icon-${variant}`, `kind=icon&variant=${variant}`, 1024, 1024)).removeAlpha().toFile(path.join(iconDir, file));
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

// Web: ana ekrana ekle simgesi.
await sharp(path.join(iconDir, 'AppIcon-1024.png')).resize(180, 180).toFile(path.join(root, 'public/apple-touch-icon.png'));

// --- Açılış ekranı -------------------------------------------------------------
// Logo 240x120 pt; storyboard onu SplashBackground rengi üstünde ortalar (her ekran boyutunda keskin).
const splashDir = path.join(catalog, 'Splash.imageset');
mkdirSync(splashDir, { recursive: true });
const splash3x = render('splash', 'kind=splash', 720, 360);
for (const scale of [1, 2, 3]) {
  await sharp(splash3x).resize(240 * scale, 120 * scale).toFile(path.join(splashDir, `splash@${scale}x.png`));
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

console.log('iOS assets written to', catalog);
