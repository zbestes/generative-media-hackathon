import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';

const sharp = (await import('sharp')).default;
const { removeMedia, writeMedia } = await import('./storage');
const { THUMB_SIZE, isThumbnailable, thumbnailFor } = await import('./thumbnail');

const bigPng = () =>
  sharp({ create: { width: 2400, height: 1600, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer();

test('a large image gets a small cached WebP thumbnail', async () => {
  await writeMedia('generated/p1/big.png', await bigPng());
  const file = await thumbnailFor('generated/p1/big.png');
  assert.ok(file);
  const meta = await sharp(file).metadata();
  assert.equal(meta.format, 'webp');
  assert.equal(meta.width, THUMB_SIZE);
  assert.equal(meta.height, Math.round((THUMB_SIZE * 1600) / 2400));
  assert.equal(await thumbnailFor('generated/p1/big.png'), file, 'second call reuses the cached file');
});

test('removing the original removes its thumbnail', async () => {
  await writeMedia('assets/p1/photo.png', await bigPng());
  const file = (await thumbnailFor('assets/p1/photo.png'))!;
  await removeMedia('assets/p1/photo.png');
  await assert.rejects(sharp(file).metadata());
  assert.equal(await thumbnailFor('assets/p1/photo.png'), null);
});

test('only raster images are thumbnailed and paths cannot leave the media folder', async () => {
  assert.ok(isThumbnailable('generated/p1/a.JPG'));
  assert.ok(!isThumbnailable('generated/p1/a.svg'));
  assert.ok(!isThumbnailable('generated/p1/a.mp4'));
  await assert.rejects(thumbnailFor('../../etc/passwd.png'), /Invalid media path/);
});
