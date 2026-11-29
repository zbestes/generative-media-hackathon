import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { FEAST_MAX_IMAGE_BYTES, toFeastWebp } from './image';

test('converts PNG to WebP within feast limits (≤1200 px, ≤2 MB)', async () => {
  const png = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#c0392b' } }).png().toBuffer();
  const webp = await toFeastWebp(png);
  const meta = await sharp(webp).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(Math.max(meta.width!, meta.height!), 1200);
  assert.ok(webp.length <= FEAST_MAX_IMAGE_BYTES);
});

test('rasterises the SVG placeholders produced in mock mode', async () => {
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="#101828"/></svg>');
  const meta = await sharp(await toFeastWebp(svg)).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, 100, 'small images are not upscaled');
});

test('a campaign image is uploaded to feast at exactly the card size', async () => {
  const portrait = await sharp({ create: { width: 960, height: 1200, channels: 3, background: '#7a4a2a' } }).png().toBuffer();
  const meta = await sharp(await toFeastWebp(portrait, { width: 1200, height: 896 })).metadata();
  assert.equal(meta.format, 'webp');
  assert.deepEqual([meta.width, meta.height], [1200, 896]);
});
