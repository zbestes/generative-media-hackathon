import assert from 'node:assert/strict';
import { test } from 'node:test';
import { colorName, colorNames } from './color-name';

test('hex colors become words a model will not print as text', () => {
  assert.equal(colorName('#7C2D12'), 'deep rust red');
  assert.equal(colorName('#FDE68A'), 'pale golden yellow');
  assert.equal(colorName('#111111'), 'black');
  assert.equal(colorName('#ffffff'), 'white');
  assert.equal(colorName('#c8a165'), 'caramel tan');
  assert.equal(colorName('#2563EB'), 'blue');
  assert.equal(colorName('not a color'), null);
});

test('several colors are joined and duplicates dropped', () => {
  assert.equal(colorNames(['#d7263d', '#111111', null]), 'red and black');
  assert.equal(colorNames(['#ffffff', '#fefefe']), 'white');
  assert.equal(colorNames([null, '']), null);
});
