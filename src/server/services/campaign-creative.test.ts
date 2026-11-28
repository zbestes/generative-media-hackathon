import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.FAL_KEY = '';
const { parseConcepts, parseCritique, repairPrompt, requestConcepts, critiqueCampaignImage } = await import('./campaign-creative.service');
type MediaProvider = import('./fal/provider').MediaProvider;

const concept = (dishes: unknown, role = 'context') => ({
  role,
  name: 'Sunday table',
  scene: 'Worn oak table with a linen napkin and a copper pan',
  light: 'Soft window light from the left',
  camera: '45 degree three-quarter',
  headlineSpace: 'the top third',
  dishes,
});

test('concepts are parsed, dish numbers become 0-based indexes and unknown dishes are dropped', () => {
  const raw = '```json\n' + JSON.stringify({ concepts: [concept([2, 9, 2]), concept([])] }) + '\n```';
  const concepts = parseConcepts(raw, 3)!;
  assert.equal(concepts.length, 2);
  assert.deepEqual(concepts[0].dishes, [1]);
  assert.deepEqual(concepts[1].dishes, [0, 1, 2], 'a concept without valid dishes uses all of them');
});

test('a hero concept keeps a single dish, as the art director brief requires', () => {
  const [hero] = parseConcepts(JSON.stringify({ concepts: [concept([3, 1], 'hero')] }), 3)!;
  assert.equal(hero.role, 'hero');
  assert.deepEqual(hero.dishes, [0]);
});

test('concept text loses quotes and hex codes, because image models print them as text', () => {
  const raw = JSON.stringify({ concepts: [{ ...concept([1]), scene: 'A "Hafta sonu" sign on a #ff0000 cloth' }] });
  const [only] = parseConcepts(raw, 1)!;
  assert.ok(!only.scene.includes('"'));
  assert.ok(!only.scene.includes('#ff0000'));
});

test('an unusable concept answer falls back to the template', () => {
  assert.equal(parseConcepts('no json here', 2), null);
  assert.equal(parseConcepts(JSON.stringify({ concepts: [{ name: 'x' }] }), 2), null);
});

const critique = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    differences: ['The kebab has extra melted cheese'],
    sameDishes: true,
    countAndPortion: true,
    nothingAdded: true,
    appetizing: true,
    noText: true,
    headlineSpace: true,
    cleanRender: true,
    fix: 'Remove the melted cheese',
    ...overrides,
  });

test('the critique passes only when every check is true, and a pass carries no fix', () => {
  const pass = parseCritique(critique())!;
  assert.equal(pass.pass, true);
  assert.equal(pass.fix, null);
  const fail = parseCritique(critique({ nothingAdded: false }))!;
  assert.equal(fail.pass, false);
  assert.equal(fail.checks.nothingAdded, false);
  assert.equal(fail.fix, 'Remove the melted cheese');
});

test('a critique with a missing check is no decision, so the image is not blocked', () => {
  const raw = JSON.parse(critique());
  delete raw.noText;
  assert.equal(parseCritique(JSON.stringify(raw)), null);
});

test('the repair prompt appends the critic fix to the original prompt', () => {
  const fail = parseCritique(critique({ nothingAdded: false }))!;
  assert.equal(repairPrompt('Base prompt', fail), 'Base prompt. Correction after review: Remove the melted cheese');
});

const fakeProvider = (output: unknown, calls: Array<Record<string, unknown>> = []): MediaProvider => ({
  mode: 'live',
  uploadFile: async () => 'https://fal/u',
  submit: async () => 'r',
  status: async () => 'COMPLETED',
  result: async () => ({}),
  run: async (_endpoint, input) => {
    calls.push(input);
    return { output };
  },
});

const brief = { campaign: { title: 'Hafta sonu', description: null }, cuisine: 'Turkish', theme: 'rustic', note: null, dishes: [{ name: 'Lahmacun', description: null }] };

test('the art director sees the dish photos and the critic sees references first, output last, at temperature 0', async () => {
  const directorCalls: Array<Record<string, unknown>> = [];
  const concepts = await requestConcepts(fakeProvider(JSON.stringify({ concepts: [concept([1])] }), directorCalls), brief, ['https://ref/1']);
  assert.equal(concepts?.length, 1);
  assert.deepEqual(directorCalls[0].image_urls, ['https://ref/1']);

  const criticCalls: Array<Record<string, unknown>> = [];
  const decision = await critiqueCampaignImage(fakeProvider(critique(), criticCalls), ['https://ref/1', 'https://ref/2'], 'https://out');
  assert.equal(decision?.pass, true);
  assert.deepEqual(criticCalls[0].image_urls, ['https://ref/1', 'https://ref/2', 'https://out']);
  assert.equal(criticCalls[0].temperature, 0);
});

test('provider errors never block: no concepts and no critique', async () => {
  const broken: MediaProvider = { ...fakeProvider(''), run: async () => { throw new Error('boom'); } };
  assert.equal(await requestConcepts(broken, brief, ['https://ref/1']), null);
  assert.equal(await critiqueCampaignImage(broken, ['https://ref/1'], 'https://out'), null);
});
