import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FeastRestaurant } from '../../shared/feast';
import { generationRequestSchema, productGenerationRequestSchema } from '../../shared/schemas';
import type { ResolvedReference } from '../db/schema';
import { buildCampaignPrompt, buildProductPrompt } from './prompts';

const restaurant: FeastRestaurant = {
  id: 'r1', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: null, coverImageUrl: null,
  address: null, phone: null, openingHours: [],
  menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const product = { name: 'Adana Kebap', description: 'Acılı zırh kıyması', category: 'Izgaralar' };
const campaign = { title: 'Hafta sonu', description: 'İki kebap alana ayran' };
const normal = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood' });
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

test("an edited dish takes the scene's camera angle instead of being pasted in", () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: true });
  assert.ok(prompt.includes('The whole photograph is taken from one consistent camera angle'));
  assert.ok(prompt.includes('from straight above while the table is seen from a lower side angle'));
  assert.ok(prompt.includes('never as a flat cut-out pasted onto the background'));
  // Sahneden (tema) sonra, kapanış cümlesinden önce.
  assert.ok(prompt.indexOf('weathered oak farmhouse table') < prompt.indexOf('one consistent camera angle'));
  assert.ok(prompt.endsWith('Everything about the food itself stays unchanged'));
  const fresh = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: false });
  assert.ok(!fresh.includes('consistent camera angle'), 'a new photograph has no source angle to reconcile');
});

test('without a source photo the product prompt describes a new photograph', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: false });
  // Konu ilk cümlede ("Subject first").
  assert.ok(prompt.startsWith('A real photograph of a single serving of Adana Kebap (Acılı zırh kıyması)'));
  assert.ok(!prompt.includes('Image 1'));
  assert.ok(!prompt.includes('stays unchanged'));
});

test('the product prompt carries the theme and the clean-frame clause as sentences, with no owner note', () => {
  const prompt = buildProductPrompt({ restaurant, product, request: normal });
  assert.ok(prompt.includes('Set on a weathered oak farmhouse table'));
  assert.ok(!prompt.includes('Additional direction'));
  // Eski istemcinin gönderdiği not menü isteğinde yok sayılır.
  assert.equal('note' in productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood', note: 'taze nane' }), false);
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

test('fine dining may move the food onto its own plate, other themes keep the plate', () => {
  const fineDining = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'fine-dining' });
  const plated = buildProductPrompt({ restaurant, product, request: fineDining, hasSourceImage: true });
  assert.ok(plated.includes('Change only the plate, surface, background, lighting and image quality'));
  assert.ok(plated.includes('the same ingredients, portion size, arrangement, garnish'));
  assert.ok(plated.includes('Served on fine matte white porcelain'));
  assert.ok(plated.endsWith('Everything about the food itself stays unchanged'));

  const kept = buildProductPrompt({ restaurant, product, request: normal, hasSourceImage: true });
  assert.ok(kept.includes('Change only the surface, background, lighting and image quality.'));
  assert.ok(kept.includes('portion size, plating, garnish'));
});

test('the bright and fresh theme adds nothing to the dish', () => {
  const request = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'bright-fresh' });
  const prompt = buildProductPrompt({ restaurant, product, request, hasSourceImage: true });
  assert.ok(prompt.includes('bright, airy late-morning daylight'));
  assert.ok(!/herb|lemon|raw ingredients|droplets/.test(prompt));
});

test('menu generation accepts only normal requests, with an optional model and aspect ratio', () => {
  assert.equal(productGenerationRequestSchema.safeParse({ mode: 'advanced', prompt: 'Overhead shot' }).success, false);
  assert.equal(productGenerationRequestSchema.safeParse({ mode: 'normal', themeId: 'restaurant' }).success, false);
  const parsed = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'dark-moody', aspectRatio: '4:5', modelKey: 'nano-banana-pro-edit' });
  assert.equal(parsed.aspectRatio, '4:5');
  assert.equal(parsed.modelKey, 'nano-banana-pro-edit');
});

const menuRef = (label: string, menuRole: 'venue' | 'logo'): ResolvedReference => ({ ...ref(label, 'image/jpeg'), menuRole });

test('restaurant photos set the scene and the theme only tints the light and color', () => {
  // Kullanıcı senaryosu: iki iç mekân fotoğrafı + Karanlık & dramatik.
  const darkMoody = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'dark-moody' });
  const references = [menuRef('salon', 'venue'), menuRef('teras', 'venue')];
  const prompt = buildProductPrompt({ restaurant, product, request: darkMoody, references, hasSourceImage: true });
  assert.ok(prompt.includes("Image 1 is the dish's own photo"));
  const venue = prompt.indexOf("Image 2 and Image 3 are photos of the restaurant's own dining room, and the setting comes from them");
  const secondary = prompt.indexOf('As a secondary style, lean the light and color grading towards a dark, dramatic look');
  assert.ok(venue > 0 && secondary > venue, 'the restaurant comes first, the theme second');
  assert.ok(prompt.includes('photograph the dish as if it is served at a table inside this restaurant'));
  assert.ok(prompt.includes('rather than pasting the photo in as a flat backdrop'));
  assert.ok(prompt.includes("the restaurant's own surfaces, materials and colors stay as they are"));
  // Temanın kendi sahnesi (zemin, arka plan) restoranın önüne geçmez; restoran yasaklarla anlatılmaz.
  assert.ok(!prompt.includes('black slate') && !prompt.includes('near-black background'));
  assert.ok(!prompt.includes('do not show its furniture'));
  assert.ok(!prompt.includes('The provided references'));
  assert.ok(prompt.includes('with no text, captions, logos, watermarks, hands or people'));
  assert.ok(prompt.endsWith('Everything about the food itself stays unchanged'));
});

test('without restaurant photos the theme still builds the whole scene', () => {
  const darkMoody = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'dark-moody' });
  const prompt = buildProductPrompt({ restaurant, product, request: darkMoody, hasSourceImage: true });
  assert.ok(prompt.includes('Set on a rough, matte black slate surface'));
  assert.ok(!prompt.includes('secondary style'));
});

test('in a restaurant-led scene fine dining keeps the dish on its own plate', () => {
  const fineDining = productGenerationRequestSchema.parse({ mode: 'normal', themeId: 'fine-dining' });
  const prompt = buildProductPrompt({ restaurant, product, request: fineDining, references: [menuRef('salon', 'venue')], hasSourceImage: true });
  assert.ok(prompt.includes('Change only the surface, background, lighting and image quality.'));
  assert.ok(prompt.includes('a refined fine-dining look') && !prompt.includes('Served on fine matte white porcelain'));
});

test('the logo is used only on a natural item and may be left out', () => {
  const references = [menuRef('salon', 'venue'), menuRef('logo', 'logo')];
  const prompt = buildProductPrompt({ restaurant, product, request: normal, references, hasSourceImage: false });
  assert.ok(prompt.includes("Image 1 is a photo of the restaurant's own dining room, and the setting comes from it"));
  assert.ok(prompt.includes("Image 2 is the restaurant's logo. Use it only if the scene already contains an item"));
  assert.ok(prompt.includes('the rim of the plate, a glass or cup, or a paper napkin'));
  assert.ok(prompt.includes('Do not add any object just to carry the logo'));
  assert.ok(prompt.includes('leave the logo out completely'));
  assert.ok(prompt.includes('Never place the logo on the table, the wall, the background or the food'));
  assert.ok(prompt.includes('Other than the logo where it fits, the image shows no text'));
  assert.ok(!prompt.includes("own photo"), 'no source photo to introduce');
});

test('advanced campaign prompts replace @N with the reference label and its tag for the model', () => {
  const references = [ref('Logo', 'image/png'), ref('Klip', 'video/mp4')];
  const request = advanced('Put @1 on the wall behind {{campaign}} while @2 plays');

  const plain = buildCampaignPrompt({ restaurant, campaign, request, kind: 'image', references, hasSourceImage: true });
  assert.ok(plain.startsWith('Put Logo (Image 2) on the wall behind Hafta sonu while Klip (Video 1) plays'));
  assert.ok(!plain.includes('The provided references'), 'no duplicate reference list when tokens are used');

  const klingO3 = buildCampaignPrompt({ restaurant, campaign, request, kind: 'video', references, modelKey: 'kling-o3-pro-v2v-edit' });
  assert.ok(klingO3.startsWith('Put Logo (@Image1) on the wall behind Hafta sonu while Klip (@Video1) plays'));
});

test('an unknown @N is left untouched', () => {
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: advanced('show @5 here'), kind: 'image', references: [] });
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
  assert.ok(fromImage.includes('rather than only a slow zoom'));
  const fromText = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video' });
  assert.ok(fromText.startsWith('A short, scroll-stopping promotional video'));
  assert.ok(fromText.includes('Focus follows the food and the action'));
  assert.ok(fromText.includes('weathered oak farmhouse table'));
});

test('campaign videos are action shots with real people and never contain text', () => {
  const short = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', video: { withAudio: false, durationSec: 5 } });
  // 5 sn: tek aksiyon, kanca ilk saniyede, sonda yemekte sabit kare.
  assert.ok(short.includes('The hook happens in the very first second: a hand reaches in and lifts the featured dish'));
  assert.ok(short.includes('The shot ends by settling on a steady close-up of the food'));
  assert.ok(!short.includes('Shot 2'));
  assert.ok(short.includes('real people with natural skin texture'));
  // Yapay zekâ görünümüne karşı: adı konmuş ışık kaynağı, ağırlıklı hareket, gren; peynir dayatılmaz.
  assert.ok(short.includes('light from real, named sources') && short.includes('fine film grain'));
  assert.ok(!short.includes('stretching cheese'));
  assert.ok(short.includes('No on-screen text, captions, subtitles, logos or watermarks'));
  assert.ok(!short.includes('slow, steady camera move'));

  const long = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', video: { withAudio: false, durationSec: 10 } });
  // 10 sn: kanca, gelişme, kapanış; kanca ilk iki saniyede.
  assert.ok(long.includes('Three quick shots joined by fast cuts'));
  assert.ok(long.includes('Shot 1, the hook, fills the first two seconds: a hand reaches in'));
  assert.ok(long.includes('Shot 2: a quick whip pan to the grill'));
  assert.ok(long.includes('Shot 3, the payoff: friends at a restaurant table share the dish'));
  assert.ok(long.includes('The final second holds steady on a close-up of the food'));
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

test('a trending hook replaces the first second of the scenario, the build and payoff stay', () => {
  const base = { restaurant, campaign, request: normal, kind: 'video' as const, video: { withAudio: false, durationSec: 10 } };
  const trending = buildCampaignPrompt({ ...base, hookType: 'sizzle_asmr' });
  assert.ok(trending.includes('Shot 1, the hook, fills the first two seconds: an extreme close-up of the dish the instant it is set down hot'), trending);
  assert.ok(trending.includes('Shot 2: a quick whip pan to the grill'));
  const plain = buildCampaignPrompt(base);
  assert.ok(plain.includes('Shot 1, the hook, fills the first two seconds: a hand reaches in'));
});

test('a campaign image prompt carries the art director concept before the references, and still forbids text', () => {
  const concept = { role: 'hero' as const, name: 'Sunday table', cue: 'several hands sharing one table', scene: 'Worn oak table with a linen napkin', light: 'Soft window light from the left', camera: 'overhead flat lay', headlineSpace: 'the top third', dishes: [0] };
  const prompt = buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'image', concept });
  assert.match(prompt, /Art direction, Sunday table: Worn oak table with a linen napkin\. Campaign cue that must read at thumbnail size: several hands sharing one table\. Light: Soft window light from the left\. Camera: overhead flat lay\. Keep the top third calm, even-toned and free of food/);
  assert.match(prompt, /Do not render any text/);
  assert.ok(prompt.indexOf('Reproduce each dish exactly') < prompt.indexOf('Art direction'), 'keep-the-dish comes before the scene');
  assert.ok(prompt.indexOf('Art direction') < prompt.indexOf('no faces'), 'constraints come last');
  assert.equal(buildCampaignPrompt({ restaurant, campaign, request: normal, kind: 'video', concept }).includes('Art direction'), false, 'video prompts ignore image concepts');
});
