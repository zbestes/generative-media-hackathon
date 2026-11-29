import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { linePath, measureText, overlaySvg, renderTextOverlay, wrapText } from './text-overlay';

const block = { centerY: 0.3, size: 0.075, background: '#111111', backgroundOpacity: 0.6, color: '#ffffff' };

test('Turkish letters have real glyphs, not empty boxes', () => {
  // Her harf sıfırdan büyük genişlik almalı (latin-ext alt kümesinden gelir).
  for (const char of 'çğıİöşüÇĞÖŞÜ') assert.ok(measureText(char, 100) > 10, char);
});

test('long text wraps by measured width and is capped at three lines', () => {
  const lines = wrapText('Közün tadı şimdi İskenderun’da, sesini açın ve izleyin lütfen', 80, 500);
  assert.ok(lines.length >= 2 && lines.length <= 3);
  for (const line of lines.slice(0, -1)) assert.ok(measureText(line, 80) <= 500, line);
});

test('the overlay is a transparent PNG of the video size with text only where the block is', async () => {
  const png = await renderTextOverlay(540, 960, [{ ...block, text: 'Sesini açın: Adana' }]);
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 540);
  assert.equal(info.height, 960);
  const alphaAt = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
  assert.equal(alphaAt(10, 10), 0, 'corners stay transparent');
  assert.equal(alphaAt(270, 900), 0, 'outside the block stays transparent');
  assert.ok(alphaAt(270, Math.round(960 * 0.3)) > 0, 'the block area is painted');
});

test('colors that are not plain hex never reach the SVG', () => {
  const svg = overlaySvg(100, 100, [{ ...block, text: 'a', background: 'red" onload="x', color: 'url(#evil)' }]);
  assert.ok(!svg.includes('onload') && !svg.includes('url('));
  assert.ok(svg.includes('#111111') && svg.includes('#ffffff'));
});

test('every Turkish letter draws without NaN, so no line is cut short', () => {
  // 2026-11-28: "a" glifi "QNaN" üretiyordu ve librsvg satırın gerisini çizmiyordu ("Hafta sonun").
  const alphabet = 'abcçdefgğhıijklmnoöprsştuüvyzABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZ0123456789 –·';
  const d = linePath(alphabet, 0, 72, 72);
  assert.ok(!d.includes('NaN'), 'path data contains NaN');
  assert.ok(!d.includes('undefined'));
});
