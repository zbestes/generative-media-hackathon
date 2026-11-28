import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignValidity } from './campaign-copy';

test('a weekend campaign counts only the Saturdays and Sundays in its range', () => {
  // 2026-11-28 cumartesi, 2026-12-05 cumartesi.
  assert.equal(campaignValidity('2026-11-28', '2026-11-29', 'weekend'), 'Cmt–Paz · 28–29 Kasım');
  assert.equal(campaignValidity('2026-11-27', '2026-11-30', 'weekend'), 'Cmt–Paz · 28–29 Kasım');
  assert.equal(campaignValidity('2026-11-28', '2026-12-05', 'weekend'), 'Hafta sonları · 28 Kasım – 5 Aralık');
  assert.equal(campaignValidity('2026-12-05', '2026-12-05', 'weekend'), 'Cumartesi · 5 Aralık');
});

test('a weekend campaign without a weekend day falls back to the plain range', () => {
  assert.equal(campaignValidity('2026-12-01', '2026-12-03', 'weekend'), '1–3 Aralık');
});

test('other campaigns show the date range, shorter within one month', () => {
  assert.equal(campaignValidity('2026-12-03', '2026-12-09', 'lunch'), '3–9 Aralık');
  assert.equal(campaignValidity('2026-11-28', '2026-12-05', null), '28 Kasım – 5 Aralık');
});

test('missing or reversed dates give no validity line', () => {
  assert.equal(campaignValidity(null, '2026-12-05', null), null);
  assert.equal(campaignValidity('2026-12-05', '2026-11-28', null), null);
});
