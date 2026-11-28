import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectImageMime } from './image-type';

const bytes = (...values: number[]) => Uint8Array.from([...values, 0, 0, 0, 0]);

test('detects jpeg, png and webp from content', () => {
  assert.equal(detectImageMime(bytes(0xff, 0xd8, 0xff, 0xe0)), 'image/jpeg');
  assert.equal(detectImageMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)), 'image/png');
  assert.equal(detectImageMime(Uint8Array.from(Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'))), 'image/webp');
});

test('rejects files that only claim to be images', () => {
  assert.equal(detectImageMime(Uint8Array.from(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))), null);
  assert.equal(detectImageMime(Uint8Array.from(Buffer.from('<html><script>alert(1)</script></html>'))), null);
  // RIFF kabı ama WEBP değil (ör. WAV / AVI)
  assert.equal(detectImageMime(Uint8Array.from(Buffer.from('RIFF\x10\x00\x00\x00WAVEfmt ', 'latin1'))), null);
  assert.equal(detectImageMime(new Uint8Array(0)), null);
  assert.equal(detectImageMime(bytes(0xff, 0xd8)), null);
});
