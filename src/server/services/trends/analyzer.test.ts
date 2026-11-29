import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseAnalysis } from './analyzer';

const good = {
  hookType: 'sizzle_asmr',
  hookDescription: 'Macro shot of köfte hitting a hot grill, fat spitting, loud sizzle in the first second.',
  format: 'reel',
  whyItWorks: 'Sound and steam stop the scroll before any text.',
  sound: 'Loud sizzle, no music for the first second',
  pacing: 'Cut every 1.5 seconds',
  tags: ['grill', 'close-up', 'asmr'],
};

test('a valid model answer becomes a typed analysis, even inside a code fence', () => {
  const result = parseAnalysis('```json\n' + JSON.stringify(good) + '\n```');
  assert.equal(result.hookType, 'sizzle_asmr');
  assert.equal(result.format, 'reel');
  assert.deepEqual(result.analysis.tags, ['grill', 'close-up', 'asmr']);
});

test('a hook type outside the allowlist is rejected, not stored', () => {
  assert.throws(() => parseAnalysis(JSON.stringify({ ...good, hookType: 'viral_dance' })), /unusable/);
});

test('an unknown format is dropped while the hook is kept', () => {
  const result = parseAnalysis(JSON.stringify({ ...good, format: 'hologram' }));
  assert.equal(result.format, null);
  assert.equal(result.hookType, 'sizzle_asmr');
});

test('long free text is cut to safe lengths and tags are capped', () => {
  const result = parseAnalysis(JSON.stringify({ ...good, hookDescription: 'x'.repeat(2000), tags: Array.from({ length: 30 }, (_, i) => `t${i}`) }));
  assert.ok(result.hookDescription.length <= 400);
  assert.equal(result.analysis.tags.length, 8);
});

test('an answer without JSON is rejected', () => {
  assert.throws(() => parseAnalysis('I think this is a sizzle video.'), /unusable/);
});
