import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickDishImages } from './showcase';

const row = (name: string, feastImageUrl: string | null) => ({ name, feastImageUrl });

test('keeps only https images that feast returned', () => {
  const picked = pickDishImages(
    [
      row('Adana Kebap', 'https://cdn.feast.example/adana.jpg'),
      row('No photo', null),
      row('Plain http', 'http://cdn.feast.example/insecure.jpg'),
      row('Script url', 'javascript:alert(1)'),
      row('Not a url', 'adana.jpg'),
    ],
    10,
  );
  assert.deepEqual(picked, [{ name: 'Adana Kebap', imageUrl: 'https://cdn.feast.example/adana.jpg' }]);
});

test('shows each image once and stops at the limit', () => {
  const picked = pickDishImages(
    [
      row('Lahmacun', 'https://cdn.feast.example/a.jpg'),
      row('Lahmacun (copy in a second project)', 'https://cdn.feast.example/a.jpg'),
      row('Humus', 'https://cdn.feast.example/b.jpg'),
      row('Künefe', 'https://cdn.feast.example/c.jpg'),
    ],
    2,
  );
  assert.deepEqual(
    picked.map((dish) => dish.imageUrl),
    ['https://cdn.feast.example/a.jpg', 'https://cdn.feast.example/b.jpg'],
  );
});
