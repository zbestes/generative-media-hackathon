import assert from 'node:assert/strict';
import { test } from 'node:test';

process.env.FAL_API_MODE = 'mock';
const { parseConcepts, parseGates, parseScores, creativeScore, repairPrompt, requestConcepts, critiqueCampaignImage } = await import('./campaign-creative.service');
type MediaProvider = import('./fal/provider').MediaProvider;

const concept = (dishes: unknown, role = 'context') => ({
  role,
  name: 'Sunday table',
  cue: 'several hands sharing one table',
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

const gates = (overrides: Record<string, unknown> = {}) =>
  JSON.stringify({
    differences: ['Kebabın üstünde fazladan eritilmiş peynir var'],
    dishIdentity: true,
    noForeignFood: true,
    noText: true,
    renderIntegrity: true,
    noRedFlags: true,
    fix: 'Remove the melted cheese',
    ...overrides,
  });

const allScores = (score: number | null, humanWarmth: number | null = score) =>
  JSON.stringify(
    Object.fromEntries(
      ['appetiteAppeal', 'focalClarity', 'campaignCue', 'thumbStop', 'headlineZone', 'themeConsistency', 'lightRealism', 'humanWarmth', 'commercialPolish'].map((key) => [
        key,
        { evidence: 'visible char and steam', score: key === 'humanWarmth' ? humanWarmth : score },
      ]),
    ),
  );

test('the gates pass only when every gate is true, and a pass carries no fix', () => {
  const pass = parseGates(gates())!;
  assert.equal(pass.pass, true);
  assert.equal(pass.fix, null);
  const fail = parseGates(gates({ noForeignFood: false }))!;
  assert.equal(fail.pass, false);
  assert.equal(fail.fix, 'Remove the melted cheese');
});

test('a gate answer with a missing gate is no decision, so the image is not blocked', () => {
  const raw = JSON.parse(gates());
  delete raw.noText;
  assert.equal(parseGates(JSON.stringify(raw)), null);
});

test('the creative score is the weighted matrix on 0-100, re-weighted without people, and 0 when a gate fails', () => {
  assert.equal(creativeScore(true, parseScores(allScores(5))), 100);
  assert.equal(creativeScore(true, parseScores(allScores(1))), 0);
  assert.equal(creativeScore(true, parseScores(allScores(3))), 50);
  // humanWarmth null: kalan ağırlıklar 93'e göre yeniden ölçeklenir, tümü 5 ise yine 100.
  assert.equal(creativeScore(true, parseScores(allScores(5, null))), 100);
  assert.equal(creativeScore(false, parseScores(allScores(5))), 0);
  assert.equal(creativeScore(true, {}), null);
});

test('a score without evidence is dropped', () => {
  const raw = JSON.parse(allScores(5));
  raw.appetiteAppeal = { evidence: '', score: 5 };
  assert.equal(parseScores(JSON.stringify(raw)).appetiteAppeal, null);
});

test('the repair prompt appends the critic fix to the original prompt', () => {
  const fail = { ...parseGates(gates({ noForeignFood: false }))!, scores: {}, score: 0 };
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
    // Eleştirmen iki çağrı yapar: kapılar (referanslarla) ve kreatif puan (yalnızca çıktı).
    const system = String(input.system_prompt ?? '');
    return { output: system.startsWith('You are the creative director') ? allScores(4) : output };
  },
});

const brief = { campaign: { title: 'Hafta sonu', description: null, intent: 'weekend' as const, offer: '2 Adana alana ayran bizden', validity: 'Cmt–Paz · 28–29 Kasım' }, cuisine: 'Turkish', theme: 'rustic', note: null, dishes: [{ name: 'Lahmacun', description: null }] };

test('the art director sees the dish photos and the critic sees references first, output last, at temperature 0', async () => {
  const directorCalls: Array<Record<string, unknown>> = [];
  const concepts = await requestConcepts(fakeProvider(JSON.stringify({ concepts: [concept([1])] }), directorCalls), brief, ['https://ref/1']);
  assert.equal(concepts?.length, 1);
  assert.deepEqual(directorCalls[0].image_urls, ['https://ref/1']);

  const criticCalls: Array<Record<string, unknown>> = [];
  const decision = await critiqueCampaignImage(fakeProvider(gates(), criticCalls), ['https://ref/1', 'https://ref/2'], 'https://out');
  assert.equal(decision?.pass, true);
  assert.equal(decision?.score, 75);
  const gateCall = criticCalls.find((call) => (call.image_urls as string[]).length === 3)!;
  const scoreCall = criticCalls.find((call) => (call.image_urls as string[]).length === 1)!;
  assert.deepEqual(gateCall.image_urls, ['https://ref/1', 'https://ref/2', 'https://out'], 'gates see references first, output last');
  assert.deepEqual(scoreCall.image_urls, ['https://out'], 'the score call never sees the references');
  assert.equal(gateCall.temperature, 0);
});

test('provider errors never block: no concepts and no critique', async () => {
  const broken: MediaProvider = { ...fakeProvider(''), run: async () => { throw new Error('boom'); } };
  assert.equal(await requestConcepts(broken, brief, ['https://ref/1']), null);
  assert.equal(await critiqueCampaignImage(broken, ['https://ref/1'], 'https://out'), null);
});

test('the art director brief carries every wizard field and the scene for the campaign type', async () => {
  const calls: Array<Record<string, unknown>> = [];
  await requestConcepts(fakeProvider(JSON.stringify({ concepts: [concept([1])] }), calls), { ...brief, note: 'yanında közlenmiş biber olsun' }, ['https://ref/1']);
  const prompt = String(calls[0].prompt);
  for (const value of ['Hafta sonu', '2 Adana alana ayran bizden', 'Cmt–Paz · 28–29 Kasım', 'yanında közlenmiş biber olsun', 'Lahmacun']) {
    assert.ok(prompt.includes(value), `brief misses ${value}`);
  }
  assert.match(String(calls[0].system_prompt), /long shared table/, 'weekend campaigns get the shared table scene');
});

test('the critic is told which extras the owner asked for', async () => {
  const calls: Array<Record<string, unknown>> = [];
  await critiqueCampaignImage(fakeProvider(gates(), calls), ['https://ref/1'], 'https://out', null, '2 Adana alana ayran bizden; yanında közlenmiş biber olsun');
  const gateCall = calls.find((call) => (call.image_urls as string[]).length === 2)!;
  assert.match(String(gateCall.prompt), /Allowed extras named by the owner: 2 Adana alana ayran bizden; yanında közlenmiş biber olsun/);
});

test('the art director is told to show a named occasion and report it', async () => {
  const calls: Array<Record<string, unknown>> = [];
  const concepts = await requestConcepts(
    fakeProvider(JSON.stringify({ concepts: [{ ...concept([1]), occasion: 'Yılbaşı' }] }), calls),
    { ...brief, campaign: { ...brief.campaign, intent: 'special' as const, offer: 'Yılbaşı akşamı tatlı ikramı' } },
    ['https://ref/1'],
  );
  assert.equal(concepts?.[0].occasion, 'Yılbaşı');
  assert.match(String(calls[0].system_prompt), /New Year: warm string lights/);
});
