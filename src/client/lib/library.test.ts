import assert from 'node:assert/strict';
import { test } from 'node:test';
import { socialBriefSchema } from '../../shared/schemas';
import { droppedImage, type LibraryItem } from './library';

const item = (overrides: Partial<LibraryItem>): LibraryItem => ({
  key: 'asset:a1',
  ref: { type: 'asset', id: 'a1' },
  source: 'upload',
  kind: 'image',
  label: 'logo.png',
  sublabel: null,
  url: '/media/assets/p/logo.png',
  mimeType: 'image/png',
  createdAt: '2026-11-28T00:00:00.000Z',
  ...overrides,
});

test('an image dropped from the content hub becomes a wizard reference with its type, id, url and name', () => {
  assert.deepEqual(droppedImage(item({})), { type: 'asset', id: 'a1', url: '/media/assets/p/logo.png', name: 'logo.png' });
  assert.deepEqual(droppedImage(item({ ref: { type: 'generation', id: 'g1' }, source: 'generated', label: 'Kampanya' }))?.type, 'generation');
});

test('videos, audio and menu dishes without a photo are not accepted by wizard image fields', () => {
  assert.equal(droppedImage(item({ kind: 'video' })), null);
  assert.equal(droppedImage(item({ kind: 'audio' })), null);
  assert.equal(droppedImage(item({ ref: { type: 'product', id: 'p1' }, source: 'product', kind: null, url: null })), null);
});

test('social references accept a previous generation dropped from the hub', () => {
  const brief = { format: 'instagram_post', goal: 'product_promo', style: 'fresh', references: [{ role: 'brand', type: 'generation', id: 'g1' }] };
  assert.ok(socialBriefSchema.safeParse(brief).success);
});
