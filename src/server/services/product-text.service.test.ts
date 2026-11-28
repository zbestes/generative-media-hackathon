import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HttpError } from '../lib/http-error';
import { parseSuggestion } from './product-text.service';

test('parses a clean JSON answer', () => {
  const text = parseSuggestion('{"description":"Közde pişmiş acılı kebap.","badges":["spicy"],"allergens":["gluten","milk"]}');
  assert.deepEqual(text, { description: 'Közde pişmiş acılı kebap.', badges: ['spicy'], allergens: ['gluten', 'milk'] });
});

test('accepts a fenced answer with surrounding prose', () => {
  const text = parseSuggestion('Here you go:\n```json\n{"description":"Taze limonata.","badges":[],"allergens":[]}\n```');
  assert.equal(text.description, 'Taze limonata.');
});

test('drops badges and allergens that feast does not accept (allowlist)', () => {
  const text = parseSuggestion('{"description":"x y z","badges":["spicy","delicious","VEGAN"],"allergens":["gluten","love"]}');
  assert.deepEqual(text.badges, ['spicy']);
  assert.deepEqual(text.allergens, ['gluten']);
});

test('tolerates missing or malformed lists', () => {
  const text = parseSuggestion('{"description":"Sade çay.","badges":"spicy"}');
  assert.deepEqual([text.badges, text.allergens], [[], []]);
});

for (const bad of ['I cannot help with that', '{"badges":[]}', '{"description":""}', '{"description": 42}', '{not json}']) {
  test(`fails closed on an unusable answer: ${bad}`, () => {
    assert.throws(
      () => parseSuggestion(bad),
      (err) => err instanceof HttpError && err.code === 'SUGGESTION_FAILED',
    );
  });
}
