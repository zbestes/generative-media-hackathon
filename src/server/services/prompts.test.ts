import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeastRestaurant } from '../../shared/feast';
import { generationRequestSchema } from '../../shared/schemas';
import type { ResolvedReference } from '../db/schema';
import { buildCampaignPrompt, buildProductPrompt } from './prompts';

const restaurant: FeastRestaurant = {
  id: 'r1', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: null, coverImageUrl: null,
  address: null, phone: null, openingHours: [],
  menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const product = { name: 'Adana Kebap', description: 'Acılı zırh kıyması', category: 'Izgaralar' };
const campaign = { title: 'Hafta sonu', description: 'İki kebap alana ayran' };
const normal = generationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood', note: 'taze nane ekle' });
const advanced = (prompt: string) => generationRequestSchema.parse({ mode: 'advanced', prompt });

const ref = (label: string, mimeType: string | null, media: string | null = `assets/${label}`): ResolvedReference => ({
  type: 'asset', id: label, label, description: null, media, mimeType,
});

test('with a source photo the product prompt is an edit that preserves the dish', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: true });
  assert.ok(prompt.startsWith('Using the provided photo as the reference for this exact dish'));
  assert.ok(prompt.includes('Keep the food itself unchanged'));
  assert.ok(prompt.includes('The dish is Adana Kebap: Acılı zırh kıyması'));
});

test('without a source photo the product prompt describes a new photograph', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: false });
  assert.ok(prompt.startsWith('A real photograph of a single dish'));
  assert.ok(!prompt.includes('provided photo'));
});

test('the product prompt carries theme, note and the clean-frame clause as sentences', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal });
  assert.ok(prompt.includes('Set on a weathered oak farmhouse table'));
  assert.ok(prompt.includes('Additional direction: taze nane ekle'));
  assert.ok(prompt.endsWith('with no text, captions, logos, watermarks, hands or people'));
  assert.ok(!prompt.includes('..'), 'no doubled full stops');
  assert.ok(!prompt.includes('—'), 'no em dash');
});

test('reference numbers follow the payload order: the source photo is Image 1', () => {
  const references = [ref('Logo', 'image/png'), ref('Masa', 'image/jpeg')];
  const withSource = buildProductPrompt({ restaurant, product, request: normal, references, hasSourceImage: true });
  assert.ok(withSource.includes("Image 1 is the dish's own photo"));
  assert.ok(withSource.includes('Logo (Image 2); Masa (Image 3)'));
  // Logo referansı varken "no logos" yasağı referansla çelişirdi.
  assert.ok(!withSource.includes('logos'));

  const withoutSource = buildProductPrompt({ restaurant, product, request: normal, references, hasSourceImage: false });
  assert.ok(withoutSource.includes('Logo (Image 1); Masa (Image 2)'));
  assert.ok(!withoutSource.includes('own photo'));
});

test('images, videos and audio are numbered separately', () => {
  const references = [ref('Klip', 'video/mp4'), ref('Logo', 'image/png'), ref('Müzik', 'audio/mpeg')];
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', references });
  assert.ok(prompt.includes('Klip (Video 1); Logo (Image 1); Müzik (Audio 1)'));
});

test('a reference without media is described in words, not numbered', () => {
  const references = [{ ...ref('Künefe', null, null), description: 'Hatay peyniri' }, ref('Logo', 'image/png')];
  const prompt = buildProductPrompt({ restaurant, product, request: normal, references });
  assert.ok(prompt.includes('Künefe (Hatay peyniri); Logo (Image 1)'));
});

test('advanced mode replaces @N with the reference label and its tag for the model', () => {
  const references = [ref('Logo', 'image/png'), ref('Klip', 'video/mp4')];
  const request = advanced('Put @1 on the wall behind {{product}} while @2 plays');

  const plain = buildProductPrompt({ restaurant, product, request, references, hasSourceImage: true });
  assert.ok(plain.startsWith('Put Logo (Image 2) on the wall behind Adana Kebap while Klip (Video 1) plays'));
  assert.ok(!plain.includes('The provided references'), 'no duplicate reference list when tokens are used');

  const klingO3 = buildProductPrompt({ restaurant, product, request, references, modelKey: 'kling-o3-pro-v2v-edit' });
  assert.ok(klingO3.startsWith('Put Logo (@Image1) on the wall behind Adana Kebap while Klip (@Video1) plays'));
});

test('an unknown @N is left untouched', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: advanced('show @5 here'), references: [] });
  assert.ok(prompt.startsWith('show @5 here'));
});

test('campaign image asks for headline space and forbids rendered text', () => {
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'image' });
  assert.ok(prompt.includes('left free so a headline can be added later'));
  assert.ok(prompt.includes('The campaign is called "Hafta sonu": İki kebap alana ayran'));
  assert.ok(prompt.endsWith('Do not render any text, letters, numbers or logos in the image'));
});

test('video from an image describes motion and keeps the image as it is', () => {
  const fromImage = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', hasSourceImage: true });
  assert.ok(fromImage.startsWith('Animate the provided image'));
  // Tema, "kareyi aynen koru" talimatıyla çelişmesin diye görselden videoda eklenmez.
  assert.ok(!fromImage.includes('weathered oak farmhouse table'));
  assert.ok(fromImage.includes('rather than only a slow zoom'));
  const fromText = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video' });
  assert.ok(fromText.startsWith('A short, scroll-stopping promotional video'));
  assert.ok(fromText.includes('weathered oak farmhouse table'));
});

test('campaign videos are action shots with real people and never contain text', () => {
  const short = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', video: { withAudio: false, durationSec: 5 } });
  assert.ok(short.includes('One short shot with one clear action: a hand reaches in and lifts the featured dish'));
  assert.ok(!short.includes('Shot 2'));
  assert.ok(short.includes('Real people with natural skin texture'));
  assert.ok(short.includes('No on-screen text, captions, subtitles, logos or watermarks'));
  assert.ok(!short.includes('slow, steady camera move'));

  const long = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', video: { withAudio: false, durationSec: 10 } });
  assert.ok(long.includes('Two short shots joined by one quick cut. Shot 1:'));
  assert.ok(long.includes('Shot 2: a quick whip pan to friends'));
});

test('native audio: default sound has no speech, a user direction replaces it, silence adds nothing', () => {
  const base = { restaurant, campaign, request: normal, kind: 'video' as const };
  const withDefault = buildCampaignPrompt({ ...base, video: { withAudio: true } });
  assert.ok(withDefault.includes('No spoken words, dialogue or voice-over'));

  const withUser = buildCampaignPrompt({ ...base, video: { withAudio: true, audioPrompt: 'cızırdayan ızgara' } });
  assert.ok(withUser.includes('Sound: cızırdayan ızgara'));
  assert.ok(!withUser.includes('No spoken words'));

  const silent = buildCampaignPrompt({ ...base, video: { withAudio: false, audioPrompt: 'ignored' } });
  assert.ok(!silent.includes('Sound:'));
});

test('sound direction never leaks into image prompts', () => {
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'image', video: { withAudio: true } });
  assert.ok(!prompt.includes('Sound:'));
});

test('normal mode video prompts stay well under the Kling 2500 character limit', () => {
  const references = Array.from({ length: 6 }, (_, i) => ref(`Referans ${i + 1}`, 'image/png'));
  const prompt = buildCampaignPrompt({
    restaurant, campaign, request: normal, kind: 'video', references, hasSourceImage: true, video: { withAudio: true },
  });
  assert.ok(prompt.length < 1800, `length ${prompt.length}`);
});
