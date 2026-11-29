import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withAbsoluteMedia } from './media';

const origin = 'https://lens.example';

test('prefixes media paths in url fields at any depth and leaves everything else alone', () => {
  const input = {
    project: { logoUrl: '/media/assets/p1/logo.webp', name: '/media is a word here', description: '/media/not-a-file' },
    assets: [{ url: '/media/assets/p1/a.webp' }],
    generations: [{ mediaUrl: '/media/generated/p1/a.mp4', prompt: 'see /media/x' }, { mediaUrl: null }],
    feastImageUrl: 'https://cdn.feast.example/a.jpg',
    count: 3,
  };
  assert.deepEqual(withAbsoluteMedia(input, origin), {
    project: { logoUrl: 'https://lens.example/media/assets/p1/logo.webp', name: '/media is a word here', description: '/media/not-a-file' },
    assets: [{ url: 'https://lens.example/media/assets/p1/a.webp' }],
    generations: [{ mediaUrl: 'https://lens.example/media/generated/p1/a.mp4', prompt: 'see /media/x' }, { mediaUrl: null }],
    feastImageUrl: 'https://cdn.feast.example/a.jpg',
    count: 3,
  });
});

test('does not mutate the response it was given', () => {
  const input = { mediaUrl: '/media/a.webp' };
  withAbsoluteMedia(input, origin);
  assert.equal(input.mediaUrl, '/media/a.webp');
});

test('is a no-op on the web, where the origin is empty', () => {
  const input = { mediaUrl: '/media/a.webp' };
  assert.equal(withAbsoluteMedia(input, ''), input);
});
