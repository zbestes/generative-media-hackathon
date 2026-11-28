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
  assert.ok(prompt.startsWith('Edit Image 1, a photo of this restaurant'));
  assert.ok(prompt.includes('Change only the surface, background, lighting and image quality'));
  assert.ok(prompt.includes('Keep the food from Image 1 exactly as it is'));
  assert.ok(prompt.includes('The dish is Adana Kebap: Acılı zırh kıyması'));
  // Kapanış cümlesi: yazılmazsa model bahsedilmeyen her şeyi değiştirilebilir sayar.
  assert.ok(prompt.endsWith('Everything about the food itself stays unchanged'));
});

test('without a source photo the product prompt describes a new photograph', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: false });
  // Konu ilk cümlede ("Subject first").
  assert.ok(prompt.startsWith('A real photograph of a single serving of Adana Kebap (Acılı zırh kıyması)'));
  assert.ok(!prompt.includes('Image 1'));
  assert.ok(!prompt.includes('stays unchanged'));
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
  assert.ok(prompt.includes('The campaign is about Hafta sonu: İki kebap alana ayran'));
  // Tırnaklı metni görsel modelleri "görsele yaz" diye okur; görselde yazı istenmiyor.
  assert.ok(!prompt.includes('"'), 'no double quotes in a text-free image prompt');
  assert.ok(prompt.endsWith('Do not render any text, letters, numbers or logos in the image'));
});

test('video from an image describes motion and keeps the image as it is', () => {
  const fromImage = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', hasSourceImage: true });
  assert.ok(fromImage.startsWith('Animate the provided image'));
  // Görselden videoda yalnızca hareket anlatılır: restoran ve kampanya cümleleri eklenmez.
  assert.ok(!fromImage.includes('Köz Ocakbaşı') && !fromImage.includes('Hafta sonu'));
  assert.ok(fromImage.includes('stay the same as in the image') && !fromImage.includes('shallow depth of field'));
  // Tema, "kareyi aynen koru" talimatıyla çelişmesin diye görselden videoda eklenmez.
  assert.ok(!fromImage.includes('weathered oak farmhouse table'));
  const fromText = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video' });
  assert.ok(fromText.startsWith('A short food commercial shot'));
  assert.ok(fromText.includes('slowly pushes in to a tight close-up'), 'camera move has a start and an end frame');
  assert.ok(fromText.includes('The shot ends on a steady, sharply focused hero frame'));
  assert.ok(fromText.includes('weathered oak farmhouse table'));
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

test('images are described by name when the model cannot receive them', () => {
  const references = [{ ...ref('Adana', 'image/png'), type: 'product' as const }, ref('Logo', 'image/png')];
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', references, acceptsImages: false });
  assert.ok(prompt.includes("Feature these items from the restaurant's menu: Adana; Logo"), prompt);
  assert.ok(!prompt.includes('provided references'));
  // Yemek yalnızca adından çiziliyor: geleneksel hâli ve mutfağı açıkça istenir.
  assert.ok(prompt.includes('Each dish looks exactly as it is traditionally made and served in Ocakbaşı cuisine'), prompt);
  const withImages = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', references });
  assert.ok(!withImages.includes('traditionally made'), 'models that see the photo need no name-only guard');
  assert.ok(!prompt.includes('Image 1'));
});

test('a model that always makes sound is steered to quiet ambience when no sound was chosen', () => {
  const base = { restaurant, campaign, request: normal, kind: 'video' as const };
  const always = buildCampaignPrompt({ ...base, video: { withAudio: false, alwaysAudio: true } });
  assert.ok(always.endsWith('with no music, no spoken words and no voice-over'));
  const switchable = buildCampaignPrompt({ ...base, video: { withAudio: false } });
  assert.ok(!switchable.includes('Sound:'));
});
