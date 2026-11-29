import sharp from 'sharp';
import type { CampaignIntent } from '../../shared/schemas';
import { linePath, measureText, wrapText } from './text-overlay';

/**
 * Kampanya kreatifi: temiz görselin üstüne başlık, fırsat, geçerlilik ve restoran adı kodla dizilir. Yazı
 * modele çizdirilmez: Türkçe harfler, tarih ve fırsat her seferinde doğru olmalı (fal Agent incelemesi, 2026-11-28).
 *
 * Ortak kurallar (fal Agent'ın oranları; feast kampanya görseli 1200x896 yataydır):
 *  - Dikey görselde yazılar ortadaki kare bandın içinde kalır (1:1 kırpmada kaybolmaz); yanlarda %6 boşluk.
 *  - Yazı boyları kısa kenara (yüksekliğe) göredir; yatay görselde de aynı oranlar geçerlidir.
 *  - Başlık yüksekliğin ~%7,5'i (sığmazsa %6), en fazla 2 satır; geçerlilik ve restoran adı ~%3.
 *  - Okunabilirlik için tam genişlik düz bant yerine gradyan perde (bant ilan gibi görünür, yemeği küçültür).
 *
 * Kampanya türü tasarımı belirler, hepsi aynı görünmesin (2026-11-28 geri bildirimi: "neden hepsi aynı"):
 *  - weekend   sıcak: sol üst, künye + marka renginde hap.
 *  - newDish   reveal: ortalı, dolu "YENİ" künyesi, konturlu fırsat, daha koyu perde.
 *  - happyHour çıkartma: başlık solda, fırsat sağ üstte eğik yuvarlak çıkartma.
 *  - lunch     ferah: açık perde üstünde koyu yazı, koyu hap.
 *  - special   şık: ortalı, harf aralıklı künye iki ince çizgiyle, köşeli rozet.
 * Açık: perdenin gerekip gerekmediğini kontrast ölçerek seçmek (WCAG 4.5:1); şimdilik perde her zaman var.
 */

export interface CampaignLayoutSpec {
  headline: string;
  offer: string | null;
  validity: string | null;
  brand: string;
  /** Rozet rengi (#rrggbb); yoksa feast kırmızısı */
  brandColor: string | null;
  /** Tasarımı seçer; null hafta sonu tasarımını kullanır */
  intent?: CampaignIntent | null;
  /** Künye metni; yoksa kampanya türünün adı (özel günde art director'ın bulduğu gün, ör. Yılbaşı) */
  kicker?: string | null;
}

type Look = 'warm' | 'reveal' | 'sticker' | 'clean' | 'festive';
const LOOK: Record<CampaignIntent, Look> = { weekend: 'warm', newDish: 'reveal', happyHour: 'sticker', lunch: 'clean', special: 'festive' };

/** Künye metni (Türkçe büyük harf, tr-TR: i → İ). */
const KICKER: Record<CampaignIntent, string> = {
  weekend: 'Hafta sonu',
  newDish: 'Yeni',
  happyHour: 'Happy hour',
  lunch: 'Öğle menüsü',
  special: 'Özel gün',
};

const HEX = /^#[0-9a-f]{6}$/i; // yalnızca #rrggbb; SVG'ye başka bir değer gitmez
const FEAST_RED = '#e5262b';
const INK = '#141414';

/** Rengin üstündeki yazı rengi: açık renkte koyu, koyu renkte beyaz. */
function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6 ? INK : '#ffffff';
}

/** Metni verilen genişliğe sığana kadar küçültür (tek satırlık öğeler için). */
function fitSize(text: string, size: number, maxWidth: number, minSize: number, tracking = 0): number {
  let current = size;
  while (current > minSize && measureText(text, current, tracking) > maxWidth) current -= 1;
  return current;
}

interface Frame {
  width: number;
  height: number;
  bandTop: number;
  /** Yazının sol x'i: kare bandın kenarı + boşluk (yatay görselde de yazı ortadaki karede kalır) */
  margin: number;
  /** Üst ve alt kenar boşluğu (kısa kenarın %6'sı) */
  edge: number;
  maxText: number;
  centered: boolean;
}

/** Hizaya göre satırın x'i. */
const lineX = (f: Frame, lineWidth: number) => (f.centered ? (f.width - lineWidth) / 2 : f.margin);

function scrims(f: Frame, look: Look): string[] {
  const light = look === 'clean';
  const color = light ? '#ffffff' : '#000000';
  const top = look === 'reveal' ? 0.78 : light ? 0.86 : 0.62;
  return [
    `<defs><linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity="${top}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient>`,
    `<linearGradient id="bottom" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${color}" stop-opacity="${light ? 0.8 : 0.55}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`,
    `<rect x="0" y="0" width="${f.width}" height="${(f.height * (look === 'reveal' ? 0.46 : 0.4)).toFixed(1)}" fill="url(#top)"/>`,
    `<rect x="0" y="${(f.height * 0.76).toFixed(1)}" width="${f.width}" height="${(f.height * 0.24).toFixed(1)}" fill="url(#bottom)"/>`,
  ];
}

/** Künye: türün adı, büyük harf ve harf aralıklı. Döner: çizilen parçalar ve altındaki y. */
function kicker(f: Frame, look: Look, text: string, color: string, textInk: string, top: number): { parts: string[]; bottom: number } {
  const size = Math.round(f.height * 0.026);
  const tracking = 0.14;
  const label = text.toLocaleUpperCase('tr-TR');
  const width = measureText(label, size, tracking);
  const x = lineX(f, width);
  const baseline = top + size;
  if (look === 'reveal') {
    // Dolu künye: marka renginde kutu.
    const padX = size * 0.7;
    const boxTop = top - size * 0.45;
    const boxH = size * 1.9;
    const boxX = (f.width - width) / 2 - padX;
    return {
      parts: [
        `<rect x="${boxX.toFixed(1)}" y="${boxTop.toFixed(1)}" width="${(width + padX * 2).toFixed(1)}" height="${boxH.toFixed(1)}" fill="${color}"/>`,
        `<path d="${linePath(label, x, baseline, size, tracking)}" fill="${inkOn(color)}"/>`,
      ],
      bottom: boxTop + boxH + size * 0.9,
    };
  }
  const parts = [`<path d="${linePath(label, x, baseline, size, tracking)}" fill="${look === 'clean' ? color : textInk}"/>`];
  if (look === 'festive') {
    // İki yanda ince çizgi.
    const gap = size;
    const lineLen = Math.min(f.width, f.height) * 0.09;
    const y = (baseline - size * 0.35).toFixed(1);
    parts.push(
      `<rect x="${(x - gap - lineLen).toFixed(1)}" y="${y}" width="${lineLen.toFixed(1)}" height="${Math.max(1.5, size * 0.08).toFixed(1)}" fill="${textInk}"/>`,
      `<rect x="${(x + width + gap).toFixed(1)}" y="${y}" width="${lineLen.toFixed(1)}" height="${Math.max(1.5, size * 0.08).toFixed(1)}" fill="${textInk}"/>`,
    );
  }
  return { parts, bottom: baseline + size * 0.9 };
}

/** Fırsat rozeti; türün biçimiyle. */
function offerBadge(f: Frame, look: Look, offer: string, color: string, top: number): string[] {
  if (look === 'sticker') {
    // Sağ üstte, kare bandın içinde eğik yuvarlak çıkartma; metin en fazla 3 satır.
    const radius = Math.min(f.width, f.height) * 0.16;
    const cx = f.width - f.margin - radius;
    const cy = f.bandTop + f.edge + radius * 1.05;
    const size = Math.round(radius * 0.26);
    const lines = wrapText(offer, size, radius * 1.55, 3);
    const lineHeight = size * 1.15;
    const startY = cy - ((lines.length - 1) * lineHeight) / 2 + size * 0.35;
    const ink = inkOn(color);
    const text = lines
      .map((line, i) => `<path d="${linePath(line, cx - measureText(line, size) / 2, startY + i * lineHeight, size)}" fill="${ink}"/>`)
      .join('');
    return [
      `<g transform="rotate(-8 ${cx.toFixed(1)} ${cy.toFixed(1)})"><circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${radius.toFixed(1)}" fill="${color}"/>`,
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(radius * 0.88).toFixed(1)}" fill="none" stroke="${ink}" stroke-opacity="0.5" stroke-width="${(radius * 0.02).toFixed(1)}" stroke-dasharray="${(radius * 0.06).toFixed(1)} ${(radius * 0.05).toFixed(1)}"/>${text}</g>`,
    ];
  }
  const size = fitSize(offer, Math.round(f.height * 0.04), f.maxText - f.height * 0.04, Math.round(f.height * 0.026));
  const padX = size * 0.6;
  const pillH = size * 1.55;
  const textWidth = measureText(offer, size);
  const x = lineX(f, textWidth + padX * 2);
  const radius = look === 'festive' ? size * 0.15 : pillH / 2;
  if (look === 'reveal') {
    // Konturlu fırsat: beyaz çerçeve, beyaz yazı.
    return [
      `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(textWidth + padX * 2).toFixed(1)}" height="${pillH.toFixed(1)}" rx="${radius.toFixed(1)}" fill="#000000" fill-opacity="0.25" stroke="#ffffff" stroke-width="${Math.max(2, size * 0.07).toFixed(1)}"/>`,
      `<path d="${linePath(offer, x + padX, top + pillH / 2 + size * 0.34, size)}" fill="#ffffff"/>`,
    ];
  }
  const fill = look === 'clean' ? INK : color;
  return [
    `<rect x="${x.toFixed(1)}" y="${top.toFixed(1)}" width="${(textWidth + padX * 2).toFixed(1)}" height="${pillH.toFixed(1)}" rx="${radius.toFixed(1)}" fill="${fill}"/>`,
    `<path d="${linePath(offer, x + padX, top + pillH / 2 + size * 0.34, size)}" fill="${inkOn(fill)}"/>`,
  ];
}

export function campaignLayoutSvg(width: number, height: number, spec: CampaignLayoutSpec): string {
  const intent = spec.intent ?? 'weekend';
  const look = LOOK[intent];
  const color = spec.brandColor && HEX.test(spec.brandColor) ? spec.brandColor : FEAST_RED;
  const textInk = look === 'clean' ? INK : '#ffffff';
  // Yazılar ortadaki kare bandın içinde kalır: dikeyde üst/alt, yatayda sol/sağ kenar kırpılabilir. feast paneli
  // 1200x896 kampanya kartını kare kırpıyor; 2026-11-28'de başlık ve rozet solda kesik göründü.
  const bandTop = Math.max(0, (height - width) / 2);
  const bandLeft = Math.max(0, (width - height) / 2);
  const edge = Math.min(width, height) * 0.06;
  const margin = bandLeft + edge;
  // Çıkartmalı tasarımda başlık sağdaki çıkartmaya çarpmasın diye daha dar.
  const maxText = (width - margin * 2) * (look === 'sticker' ? 0.62 : 1);
  const f: Frame = { width, height, bandTop, margin, edge, maxText, centered: look === 'reveal' || look === 'festive' };
  const parts = scrims(f, look);

  const k = kicker(f, look, spec.kicker?.trim() || KICKER[intent], color, textInk, bandTop + edge);
  parts.push(...k.parts);

  let size = Math.round(height * 0.075);
  let lines = wrapText(spec.headline, size, maxText, 3);
  if (lines.length > 2) {
    size = Math.round(height * 0.06);
    lines = wrapText(spec.headline, size, maxText, 2);
  }
  const lineHeight = size * 1.12;
  let cursor = k.bottom + size * 0.8;
  for (const line of lines) {
    parts.push(`<path d="${linePath(line, lineX(f, measureText(line, size)), cursor, size)}" fill="${textInk}"/>`);
    cursor += lineHeight;
  }

  // Rozet, başlığın son satırının inişinden (descender) yarım satır aşağıda başlar.
  if (spec.offer) parts.push(...offerBadge(f, look, spec.offer, color, cursor - lineHeight + size * 0.6));

  // Alt satır: geçerlilik solda, restoran adı sağda, aralarında en az genişliğin %8'i. Sığmazlarsa geçerlilik bir satır
  // yukarı çıkar (2026-11-28: "Hafta sonları · 28 Kasım – 5 Aralık" ile "Moda Kahvaltı Evi" birbirine değiyordu).
  const small = Math.round(height * 0.03);
  const minSmall = Math.round(height * 0.024);
  const baseline = height - bandTop - edge;
  const available = width - margin * 2;
  const brandSize = fitSize(spec.brand, small, available * 0.45, minSmall);
  const brandWidth = measureText(spec.brand, brandSize);
  parts.push(`<path d="${linePath(spec.brand, width - margin - brandWidth, baseline, brandSize)}" fill="${textInk}"/>`);
  if (spec.validity) {
    const sameLine = available - brandWidth - Math.min(width, height) * 0.08;
    const validitySize = fitSize(spec.validity, small, sameLine, minSmall);
    const fits = measureText(spec.validity, validitySize) <= sameLine;
    const size = fits ? validitySize : fitSize(spec.validity, small, available, minSmall);
    const y = fits ? baseline : baseline - brandSize * 1.5;
    parts.push(`<path d="${linePath(spec.validity, margin, y, size)}" fill="${textInk}"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
}

/** feast kampanya kartının ölçüsü: kreatif her zaman tam bu boyuttadır (kesik yazı da boş kenar da yok). */
export const CAMPAIGN_CARD_SIZE = { width: 1200, height: 896 } as const;

/**
 * Temiz görseli kampanya kartına oturtur: önce fotoğraf 1200x896'ya kırpılarak doldurulur (sharp "attention" en
 * dikkat çeken bölgeyi, yemeği, kadrajda tutar), yazılar sonra bu kadraja göre dizilir. Böylece başka ölçüde üretilmiş
 * eski görseller de boşluksuz, yazısı kesilmeden 1200x896 olur (2026-11-28: dikey kreatif yatay kartta kesiliyordu).
 */
export async function composeCampaignImage(input: string | Buffer, spec: CampaignLayoutSpec): Promise<Buffer> {
  const { width, height } = CAMPAIGN_CARD_SIZE;
  const base = await sharp(input).resize(width, height, { fit: 'cover', position: sharp.strategy.attention }).png().toBuffer();
  const layer = Buffer.from(campaignLayoutSvg(width, height, spec));
  return sharp(base).composite([{ input: layer, top: 0, left: 0 }]).jpeg({ quality: 90 }).toBuffer();
}
