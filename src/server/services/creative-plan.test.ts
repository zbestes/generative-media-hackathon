import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';

// env.ts import anında okunur: geçici veri klasörü ve mock fal ile hermetik çalış.
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'feast-lens-test-'));
process.env.FAL_API_MODE = 'mock';

const { parseCreativePlan, requestCreativePlan } = await import('./creative-plan.service');
const { buildSocialPrompt } = await import('./prompts');
const { socialBriefSchema } = await import('../../shared/schemas');
type MediaProvider = import('./fal/provider').MediaProvider;

const answer = JSON.stringify({
  dish: 'A bowl of red lentil soup with a swirl of chili butter, lemon wedge on the side, in a white ceramic bowl.',
  imageAction: 'a spoon lifts a spoonful with steam rising',
  videoScenario: { hook: 'a spoon breaks the chili butter swirl as steam rises', build: 'a hand squeezes the lemon over the soup', payoff: 'a guest dips bread into the soup and smiles' },
  setting: 'warm wooden tables, green tiled walls and pendant lamps',
  props: 'lemon wedges, flatbread, a small dish of chili flakes',
  ownerDirection: 'show a cosy winter evening mood with steam',
});

function fakeProvider(run: () => Promise<unknown>): MediaProvider & { calls: number } {
  const provider = {
    mode: 'live' as const,
    calls: 0,
    async run() {
      provider.calls += 1;
      return run();
    },
    async uploadFile() {
      return 'https://fal.media/x.png';
    },
    async submit() {
      return 'r';
    },
    async status() {
      return 'COMPLETED' as const;
    },
    async result() {
      return {};
    },
  };
  return provider;
}

const input = async () => ({ brief: { goal: 'product_promo' }, images: [{ role: 'dish' as const, url: 'https://x/dish.png' }] });

test('parses a fenced answer and strips quotes, hex codes and trailing full stops', () => {
  const plan = parseCreativePlan('```json\n{"dish":"A \\"famous\\" kebab on #7C2D12 plate.","imageAction":"a hand tears the bread.","videoScenario":"oops","setting":"","props":"","ownerDirection":""}\n```');
  assert.ok(plan);
  assert.equal(plan.dish, 'A famous kebab on plate');
  assert.equal(plan.imageAction, 'a hand tears the bread');
  assert.equal(plan.videoScenario, null, 'a malformed scenario falls back to the template scenario');
});

test('an unusable answer gives no plan', () => {
  for (const bad of ['sorry', '{}', '{"dish":""}', '{not json}']) assert.equal(parseCreativePlan(bad), null, bad);
});

test('the same brief shares one model call; failures are not cached', async () => {
  const ok = fakeProvider(async () => ({ output: answer }));
  const [a, b] = await Promise.all([requestCreativePlan(ok, 'k1', input), requestCreativePlan(ok, 'k1', input)]);
  assert.equal(ok.calls, 1);
  assert.equal(a?.imageAction, 'a spoon lifts a spoonful with steam rising');
  assert.deepEqual(a, b);

  const failing = fakeProvider(async () => {
    throw new Error('rate limited');
  });
  assert.equal(await requestCreativePlan(failing, 'k2', input), null, 'errors fall back to the template');
  assert.equal(await requestCreativePlan(failing, 'k2', input), null);
  assert.equal(failing.calls, 2, 'a failed plan is retried on the next request');
});

test('mock mode never calls the model', async () => {
  const provider = { ...fakeProvider(async () => ({ output: answer })), mode: 'mock' as const };
  assert.equal(await requestCreativePlan(provider, 'k3', input), null);
});

const restaurant = {
  id: 'r', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: null, coverImageUrl: null, address: null,
  phone: null, openingHours: [], menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const plan = parseCreativePlan(answer)!;
const ref = (role: 'product' | 'venue', id: string) => ({
  role, type: 'asset' as const, id, label: id, description: null, media: `assets/${id}.png`, mimeType: 'image/png',
});

test('a social image uses the dish-specific action, the dish and the venue, and the translated notes', () => {
  const brief = socialBriefSchema.parse({ format: 'instagram_post', goal: 'product_promo', style: 'traditional', extra: 'kış akşamı havası' });
  const prompt = buildSocialPrompt({
    restaurant, brief, output: 'image', references: [ref('product', 'a'), ref('venue', 'b')], referencesAsMedia: true, animatesImage: false, plan,
  });
  assert.ok(prompt.includes('The food: A bowl of red lentil soup'));
  assert.ok(prompt.includes('The dining room: warm wooden tables, green tiled walls'));
  assert.ok(prompt.includes('Scene: shot at 45°, the dish is the hero and fills most of the frame; a spoon lifts a spoonful with steam rising'));
  assert.ok(!prompt.includes('a piece of bread enters from the left'), 'the generic action is replaced');
  assert.ok(prompt.includes('Small props that suit this food: lemon wedges'));
  assert.ok(prompt.includes("The owner's request: show a cosy winter evening mood with steam"));
  assert.ok(!prompt.includes('kış akşamı'), 'the Turkish note is replaced by its English direction');
});

test('without a venue photo the planned setting is not used', () => {
  const brief = socialBriefSchema.parse({ format: 'instagram_post', goal: 'product_promo', style: 'minimal' });
  const prompt = buildSocialPrompt({ restaurant, brief, output: 'image', references: [ref('product', 'a')], referencesAsMedia: true, animatesImage: false, plan });
  assert.ok(!prompt.includes('The dining room:'));
});

test('videos use the planned scenario for this dish; a trending hook still owns the first second', () => {
  const brief = socialBriefSchema.parse({ format: 'instagram_reels', goal: 'product_promo', style: 'playful', video: { durationSec: 10 } });
  const base = { restaurant, brief, output: 'video' as const, references: [ref('product', 'a')], referencesAsMedia: true, animatesImage: false, plan };
  const prompt = buildSocialPrompt(base);
  assert.ok(prompt.includes('Shot 1, the hook, fills the first two seconds: a spoon breaks the chili butter swirl as steam rises'));
  assert.ok(prompt.includes('Shot 2: a hand squeezes the lemon over the soup'));
  assert.ok(prompt.includes('Shot 3, the payoff: a guest dips bread into the soup and smiles'));
  const hooked = buildSocialPrompt({ ...base, hookType: 'pov_arrival' });
  assert.ok(!hooked.includes('a spoon breaks the chili butter swirl'), 'the trend hook replaces the planned hook');
  assert.ok(hooked.includes('Shot 2: a hand squeezes the lemon over the soup'), 'the planned build stays');
});
