import { readFileSync } from 'node:fs';
import path from 'node:path';
import opentype, { type Font, type PathCommand } from 'opentype.js';
import sharp from 'sharp';

/**
 * Videonun üstüne binecek Türkçe yazıyı şeffaf bir PNG olarak çizer. Yazı, yazı tipinin glif çizgilerinden SVG
 * yoluna çevrilir (opentype.js) ve sharp ile rasterleştirilir: sistemde yazı tipi ya da ffmpeg'in drawtext
 * filtresi (freetype) gerekmez, Türkçe harfler (ç ğ ı İ ö ş ü) her ortamda aynı çıkar.
 *
 * Yazı tipi: Instrument Sans Bold, OFL-1.1 (assets/fonts, lisansı yanında; fontsource 5.3.0 paketinden alındı).
 * Dosyalar alt kümelere bölünmüştür: temel Latin harfler "latin", ğ ş ı İ gibi harfler "latin-ext" dosyasındadır;
 * her karakter, glifi olan dosyadan alınır. Docker imajı assets/ klasörünü kopyalar; sunucu proje kökünden çalışır.
 */
const FONT_DIR = path.resolve('assets/fonts');
const FONT_FILES = ['instrument-sans-latin-700-normal.woff', 'instrument-sans-latin-ext-700-normal.woff'];

let fonts: Font[] | null = null;
function loadFonts(): Font[] {
  if (!fonts) {
    fonts = FONT_FILES.map((file) => {
      const buffer = readFileSync(path.join(FONT_DIR, file));
      return opentype.parse(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
    });
  }
  return fonts;
}

/** Karakterin glifini içeren ilk yazı tipi; hiçbiri içermiyorsa ilk yazı tipi (boş kutu yerine boşluk genişliği). */
function fontFor(char: string): Font {
  const list = loadFonts();
  return list.find((font) => font.charToGlyphIndex(char) > 0) ?? list[0];
}

/** tracking: harf arası boşluk, yazı boyuna oranla (ör. 0.12 = boyun %12'si; büyük harf künyeler için). */
export function measureText(text: string, size: number, tracking = 0): number {
  let width = 0;
  for (const char of text) width += fontFor(char).getAdvanceWidth(char, size) + size * tracking;
  return width - (text.length ? size * tracking : 0);
}

const num = (value: number | undefined) => (Number.isFinite(value) ? (value as number).toFixed(1) : null);

/**
 * Glif komutlarını SVG yol verisine çevirir. opentype.js'in toPathData'sı Instrument Sans'ın "a" glifinde kontrol
 * noktası tanımsız bir eğri için "QNaN" yazıyordu; librsvg NaN'ı görünce yolun gerisini çizmiyordu ve "Hafta sonuna
 * özel" "Hafta sonun" olarak basılıyordu (2026-11-28, kampanya görseli ve video kancaları). Kontrol noktası geçersiz
 * eğri düz çizgiye düşer; uç noktası geçersiz komut atlanır.
 */
function commandsToPath(commands: PathCommand[]): string {
  const out: string[] = [];
  for (const c of commands) {
    if (c.type === 'Z') {
      out.push('Z');
      continue;
    }
    const x = num(c.x);
    const y = num(c.y);
    if (x === null || y === null) continue;
    if (c.type === 'Q') {
      const x1 = num(c.x1);
      const y1 = num(c.y1);
      out.push(x1 !== null && y1 !== null ? `Q${x1} ${y1} ${x} ${y}` : `L${x} ${y}`);
    } else if (c.type === 'C') {
      const [x1, y1, x2, y2] = [num(c.x1), num(c.y1), num(c.x2), num(c.y2)];
      out.push(x1 !== null && y1 !== null && x2 !== null && y2 !== null ? `C${x1} ${y1} ${x2} ${y2} ${x} ${y}` : `L${x} ${y}`);
    } else {
      out.push(`${c.type}${x} ${y}`);
    }
  }
  return out.join('');
}

/** Bir satırın SVG yol verisi; her karakter kendi yazı tipinden, yan yana dizilir. */
export function linePath(text: string, x: number, baseline: number, size: number, tracking = 0): string {
  let cursor = x;
  const parts: string[] = [];
  for (const char of text) {
    const font = fontFor(char);
    parts.push(commandsToPath(font.getPath(char, cursor, baseline, size).commands));
    cursor += font.getAdvanceWidth(char, size) + size * tracking;
  }
  return parts.join(' ');
}

/** Kelimeleri genişliğe göre satırlara böler; tek kelime sığmıyorsa kendi satırında kalır. */
export function wrapText(text: string, size: number, maxWidth: number, maxLines = 3): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (current && measureText(candidate, size) > maxWidth) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, maxLines);
}

export interface TextBlock {
  text: string;
  /** Bloğun dikey merkezi, karenin yüksekliğine oranla (0 üst, 1 alt) */
  centerY: number;
  /** Yazı boyu, karenin genişliğine oranla */
  size: number;
  /** Satır arkasındaki kutunun rengi (#rrggbb) ve opaklığı */
  background: string;
  backgroundOpacity: number;
  color: string;
}

const HEX = /^#[0-9a-f]{6}$/i; // yalnızca #rrggbb; SVG'ye giden renk başka bir şey olamaz
const safeColor = (value: string, fallback: string) => (HEX.test(value) ? value : fallback);

export function overlaySvg(width: number, height: number, blocks: readonly TextBlock[]): string {
  const shapes: string[] = [];
  for (const block of blocks) {
    const size = Math.round(width * block.size);
    const lines = wrapText(block.text, size, width * 0.82);
    const lineHeight = size * 1.28;
    const padX = size * 0.45;
    const padY = size * 0.2;
    const top = height * block.centerY - (lines.length * lineHeight) / 2;
    lines.forEach((line, i) => {
      const lineWidth = measureText(line, size);
      const x = (width - lineWidth) / 2;
      const boxTop = top + i * lineHeight;
      const baseline = boxTop + padY + size * 0.82;
      shapes.push(
        `<rect x="${(x - padX).toFixed(1)}" y="${boxTop.toFixed(1)}" width="${(lineWidth + padX * 2).toFixed(1)}" height="${(lineHeight - size * 0.06).toFixed(1)}" rx="${(size * 0.18).toFixed(1)}" fill="${safeColor(block.background, '#111111')}" fill-opacity="${block.backgroundOpacity}"/>`,
        `<path d="${linePath(line, x, baseline, size)}" fill="${safeColor(block.color, '#ffffff')}"/>`,
      );
    });
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${shapes.join('')}</svg>`;
}

/** Şeffaf PNG: videoyla aynı boyutta, yalnızca yazı blokları dolu. */
export async function renderTextOverlay(width: number, height: number, blocks: readonly TextBlock[]): Promise<Buffer> {
  return sharp(Buffer.from(overlaySvg(width, height, blocks))).png().toBuffer();
}
