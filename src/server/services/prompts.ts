import type { FeastMenuTheme, FeastRestaurant } from '../../shared/feast';
import type { GenerationRequest } from '../../shared/schemas';
import { getTheme, type ThemeId } from '../../shared/themes';
import type { Campaign, Product, ResolvedReference } from '../db/schema';

/**
 * Prompt mühendisliği tek yerde: normal modda tema + restoran bilgisinden prompt kurulur,
 * gelişmiş modda kullanıcının yazdığı prompt'taki {{değişkenler}} doldurulur.
 *
 * Yazım ilkeleri (Google'ın görsel üretim rehberi, https://ai.google.dev/gemini-api/docs/image-generation):
 * - Anahtar kelime listesi değil, sahneyi anlatan cümleler ("Describe the scene, don't just list keywords").
 * - Görselin amacı söylenir (menü fotoğrafı, kampanya görseli).
 * - Fotoğraf dili kullanılır: çekim açısı, lens, ışık.
 * - Düzenlemede neyin aynı kalacağı açıkça yazılır ("Keep everything else the same").
 * - İstenmeyenler olumlu tarifle verilir; varsayılan görsel modeli negatif prompt alanı kabul etmez.
 * Parçalar join() ile ". " kullanılarak birleştirilir; bu yüzden sonlarında nokta yoktur.
 *
 * fal modellerine özgü kurallar (her modelin fal şemasından, fal.ai/api/openapi/queue/openapi.json?endpoint_id=...):
 * - Görseller modele [kaynak fotoğraf, ...referanslar] sırasıyla gider (config/models.ts, allImages). Prompt'taki
 *   numaralar bu sırayı izler: kaynak fotoğraf varsa o "Image 1"dir, ilk referans "Image 2" olur.
 * - Wan reference-to-video referansları konumla okur ("the subject in Image 1 walks past Video 1");
 *   Kling O3 video edit ise "@Image1", "@Video1" etiketlerini bekler.
 * - Sesi kendisi üreten video modellerinde (Kling 3.0, Seedance, Wan) ayrı bir ses alanı yoktur: ses tarifi
 *   prompt'un içinde verilir. Kling konuşmayı yalnızca İngilizce ve Çince üretir, diğer dilleri İngilizceye
 *   çevirir; bu yüzden kullanıcı ses tarifi vermediyse konuşma istenmez.
 * - Kling O3 video edit prompt'u en fazla 2500 karakterdir (config/models.ts, maxPromptLength). Normal mod
 *   prompt'ları bunun çok altında tutulur; sınırı aşan gelişmiş mod prompt'u kuyruğa alınmadan reddedilir.
 */

/** Kaynak fotoğraf yok: yemek adından ve açıklamasından sıfırdan üretim. */
const PRODUCT_CREATE =
  "A real photograph of a single dish for a restaurant's digital menu, taken on location by a professional food photographer, not a digital render. The dish fills most of the frame, shot from a 45-degree angle with an 85mm lens at f/2.8, so the front of the dish is in crisp focus and the background falls softly out of focus. The food looks freshly cooked and genuinely edible, with honest textures such as uneven browning, char marks, crumbs, a natural sheen of oil or sauce and slightly irregular shapes, in natural colors and a realistic portion size";

/** Kaynak fotoğraf var: yemek aynı kalır, yalnızca sahne ve çekim kalitesi değişir. */
const PRODUCT_EDIT =
  "Using the provided photo as the reference for this exact dish, create a professional photograph of it for a restaurant's digital menu. Keep the food itself unchanged: the same ingredients, portion, plating and proportions. Change only the surface, background, lighting and image quality, so it looks like a real photograph by a professional food photographer, in sharp focus with natural colors and the food's own honest textures, never airbrushed, plastic or artificially perfect";

const PRODUCT_CLEAN = 'The image shows only the dish and its setting, with no text, captions, logos, watermarks, hands or people';
/** Referans bırakıldıysa (ör. logo) onları yasaklamamak için yalnızca sonradan eklenen yazılar dışlanır. */
const PRODUCT_CLEAN_WITH_REFERENCES = 'Add no captions, watermarks, hands or people beyond what the references show';

const CAMPAIGN_IMAGE_BASE =
  'A promotional visual for a restaurant campaign, composed for social media and shot like a real editorial food photograph rather than a digital render. The food is the hero: freshly made and genuinely appetizing, with honest textures, realistic colors and natural light, and one calm, uncluttered area of background left free so a headline can be added later';

// Görsel modelleri Türkçe metni sıkça bozuk yazar; başlık arayüzde ayrıca eklenir.
const CAMPAIGN_IMAGE_CLEAN = 'Do not render any text, letters, numbers or logos in the image';

const CAMPAIGN_VIDEO_BASE =
  'A short promotional video for a restaurant campaign that looks like real footage shot on a cinema camera, with natural light, realistic physics and true-to-life food textures. Bring the scene to life with one slow, steady camera move, such as a gentle push-in or a slight orbit, and natural motion that suits the dish, such as rising steam, a sizzle, a slow pour or drops of condensation. Keep the food, plating and framing consistent from the first frame to the last, in a single continuous shot with no cuts and no on-screen text';

/** Görselden video (Kling image-to-video): görünümü görsel belirler, prompt yalnızca hareketi anlatır. */
const CAMPAIGN_VIDEO_FROM_IMAGE =
  'Animate the provided image into a short promotional video for a restaurant campaign. Keep the food, plating, colors and framing exactly as they are in the image. Add one slow, steady camera move, such as a gentle push-in, and natural motion with realistic physics that suits the dish, such as rising steam, a sizzle, a slow pour or drops of condensation, in a single continuous shot with no cuts and no on-screen text';

/** Yalnızca negatif prompt alanı olan modellere (video) gönderilir. */
export const DEFAULT_NEGATIVE_PROMPT =
  'blurry, low resolution, distorted or melting food, morphing shapes, flickering, jump cuts, on-screen text, subtitles, watermark, logo, cartoon style, CGI, 3D render, oversaturated colors, airbrushed or plastic-looking food';

function restaurantThemePrompt(theme: FeastMenuTheme): string {
  const colors = [theme.primaryColor, theme.secondaryColor].filter(Boolean).join(' and ');
  const parts = [
    theme.style ? `Styled to match the restaurant's own look: ${theme.style}` : null,
    colors ? `Props and background accents pick up the restaurant's brand color (${colors})` : null,
  ].filter(Boolean);
  // feast'ten tema verisi gelmediyse nötr stüdyo sahnesine düşülür.
  return parts.length ? parts.join('. ') : getTheme('minimal-studio').prompt;
}

export function themePrompt(themeId: ThemeId, restaurant: FeastRestaurant): string {
  return themeId === 'restaurant' ? restaurantThemePrompt(restaurant.menuTheme) : getTheme(themeId).prompt;
}

function fillTemplate(template: string, vars: Record<string, string | null | undefined>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => vars[key] ?? '');
}

/** Parçaları cümle cümle birleştirir; sonu zaten noktalama ile biten parçaya ikinci nokta eklenmez. */
const join = (parts: Array<string | null | undefined>) =>
  parts
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part))
    .map((part) => (part.endsWith('.') || part.endsWith('!') || part.endsWith('?') ? part.slice(0, -1) : part))
    .join('. ');

// ---------------------------------------------------------------------------
// Referanslar (panelden sürüklenen öğeler)
// ---------------------------------------------------------------------------

type MediaKind = 'Image' | 'Video' | 'Audio';

function mediaKind(mimeType: string | null): MediaKind {
  if (mimeType?.startsWith('video/')) return 'Video';
  if (mimeType?.startsWith('audio/')) return 'Audio';
  return 'Image';
}

/** Referansları "@Image1" biçiminde bekleyen modeller (fal şemasındaki prompt açıklamasına göre). */
const AT_TAG_MODELS: ReadonlySet<string> = new Set(['kling-o3-pro-v2v-edit']);

export interface PromptMediaContext {
  /** Modele bir kaynak görsel gönderiliyor mu (payload'da ilk görsel olur) */
  hasSourceImage?: boolean;
  /** Katalogdaki model anahtarı; verilmezse konumsal ("Image 2") etiket kullanılır */
  modelKey?: string;
}

/**
 * Her referansın modele gönderildiği konuma karşılık gelen etiketi ("Image 2", "@Video1"...).
 * Görseli olmayan referanslar (fotoğrafsız ürün) için null döner: onlar metin olarak anlatılır.
 */
function referenceTags(refs: ResolvedReference[], media: PromptMediaContext): Array<string | null> {
  const atTags = media.modelKey !== undefined && AT_TAG_MODELS.has(media.modelKey);
  const counters: Record<MediaKind, number> = { Image: media.hasSourceImage ? 1 : 0, Video: 0, Audio: 0 };
  return refs.map((ref) => {
    if (!ref.media) return null;
    const kind = mediaKind(ref.mimeType);
    counters[kind] += 1;
    return atTags ? `@${kind}${counters[kind]}` : `${kind} ${counters[kind]}`;
  });
}

function describeReference(ref: ResolvedReference, tag: string | null): string {
  // Görseli olmayan ürün: adı ve açıklaması metin olarak kullanılır.
  if (!tag) return ref.description ? `${ref.label} (${ref.description})` : ref.label;
  return `${ref.label} (${tag})`;
}

/** Gelişmiş moddaki @1, @2... işaretlerini referansın adı ve modeldeki etiketiyle değiştirir. */
function applyReferenceTokens(
  prompt: string,
  refs: ResolvedReference[],
  tags: Array<string | null>,
): { text: string; usedTokens: boolean } {
  let usedTokens = false;
  // "@" ve ardından gelen rakamlar: arayüzün eklediği referans işareti (@1, @2...).
  const text = prompt.replace(/@(\d+)/g, (match, num: string) => {
    const index = Number(num) - 1;
    const ref = refs[index];
    if (!ref) return match;
    usedTokens = true;
    return describeReference(ref, tags[index] ?? null);
  });
  return { text, usedTokens };
}

/** Referansları modele gönderildikleri sırayla tanıtır; kaynak görsel varsa onun da hangisi olduğunu söyler. */
function referenceContext(
  refs: ResolvedReference[],
  tags: Array<string | null>,
  media: PromptMediaContext,
  sourceLabel: string,
): string | null {
  if (refs.length === 0) return null;
  const list = refs.map((ref, i) => describeReference(ref, tags[i] ?? null)).join('; ');
  const hasImageReference = refs.some((ref) => ref.media && mediaKind(ref.mimeType) === 'Image');
  const source = media.hasSourceImage && hasImageReference ? `Image 1 is ${sourceLabel}. ` : '';
  return `${source}The provided references, in order: ${list}. Keep each referenced item recognisable`;
}

/** Sesi kendisi üreten video modelleri için ses tarifi; ses istenmiyorsa null. */
function soundDirection(video: VideoPromptOptions | undefined): string | null {
  if (!video?.withAudio) return null;
  if (video.audioPrompt) return `Sound: ${video.audioPrompt}`;
  return 'Sound: natural ambience that matches the action, such as sizzling, pouring and gentle kitchen sounds, with soft background music. No spoken words, dialogue or voice-over';
}

export interface VideoPromptOptions {
  withAudio: boolean;
  audioPrompt?: string;
}

function advancedPrompt(
  request: Extract<GenerationRequest, { mode: 'advanced' }>,
  vars: Record<string, string | null | undefined>,
  restaurant: FeastRestaurant,
  refs: ResolvedReference[],
  media: PromptMediaContext,
  sourceLabel: string,
  video?: VideoPromptOptions,
): string {
  const tags = referenceTags(refs, media);
  const { text, usedTokens } = applyReferenceTokens(fillTemplate(request.prompt, vars), refs, tags);
  return join([
    text,
    usedTokens ? null : referenceContext(refs, tags, media, sourceLabel),
    request.themeId ? themePrompt(request.themeId, restaurant) : null,
    // Kullanıcının yazdığı ses tarifi yalnızca verildiyse eklenir; gelişmiş modda varsayılan eklenmez.
    video?.withAudio && video.audioPrompt ? `Sound: ${video.audioPrompt}` : null,
  ]);
}

// ---------------------------------------------------------------------------
// Prompt kurucular
// ---------------------------------------------------------------------------

export function buildProductPrompt(opts: {
  restaurant: FeastRestaurant;
  product: Pick<Product, 'name' | 'description' | 'category'>;
  request: GenerationRequest;
  references?: ResolvedReference[];
  /** Modele ürünün kaynak fotoğrafı gönderiliyor mu (düzenleme) yoksa sıfırdan mı üretiliyor */
  hasSourceImage?: boolean;
  modelKey?: string;
}): string {
  const { restaurant, product, request, references = [], hasSourceImage = false } = opts;
  const media: PromptMediaContext = { hasSourceImage, modelKey: opts.modelKey };
  const sourceLabel = "the dish's own photo";

  if (request.mode === 'advanced') {
    return advancedPrompt(
      request,
      { product: product.name, description: product.description, category: product.category, restaurant: restaurant.name },
      restaurant,
      references,
      media,
      sourceLabel,
    );
  }

  return join([
    hasSourceImage ? PRODUCT_EDIT : PRODUCT_CREATE,
    `The dish is ${[product.name, product.description].filter(Boolean).join(': ')}`,
    restaurant.cuisine ? `It belongs to this cuisine: ${restaurant.cuisine}` : null,
    themePrompt(request.themeId, restaurant),
    referenceContext(references, referenceTags(references, media), media, sourceLabel),
    request.note ? `Additional direction: ${request.note}` : null,
    references.length > 0 ? PRODUCT_CLEAN_WITH_REFERENCES : PRODUCT_CLEAN,
  ]);
}

export function buildCampaignPrompt(opts: {
  restaurant: FeastRestaurant;
  campaign: Pick<Campaign, 'title' | 'description'>;
  request: GenerationRequest;
  kind: 'image' | 'video';
  references?: ResolvedReference[];
  /** Videoda: seçili kampanya görseli başlangıç karesi olarak gönderiliyor mu */
  hasSourceImage?: boolean;
  modelKey?: string;
  video?: VideoPromptOptions;
}): string {
  const { restaurant, campaign, request, kind, references = [], hasSourceImage = false } = opts;
  const media: PromptMediaContext = { hasSourceImage, modelKey: opts.modelKey };
  const sourceLabel = 'the campaign image to animate';
  const video = kind === 'video' ? opts.video : undefined;
  const animatesImage = kind === 'video' && hasSourceImage;

  if (request.mode === 'advanced') {
    return advancedPrompt(
      request,
      { campaign: campaign.title, description: campaign.description, restaurant: restaurant.name },
      restaurant,
      references,
      media,
      sourceLabel,
      video,
    );
  }

  return join([
    kind === 'image' ? CAMPAIGN_IMAGE_BASE : animatesImage ? CAMPAIGN_VIDEO_FROM_IMAGE : CAMPAIGN_VIDEO_BASE,
    `It is for the restaurant ${restaurant.name}${restaurant.cuisine ? `, which serves ${restaurant.cuisine}` : ''}`,
    `The campaign is called "${campaign.title}"${campaign.description ? `: ${campaign.description}` : ''}`,
    // Görselden videoda sahneyi görsel belirler; tema cümlesi "kareyi aynen koru" talimatıyla çelişirdi.
    animatesImage ? null : themePrompt(request.themeId, restaurant),
    referenceContext(references, referenceTags(references, media), media, sourceLabel),
    request.note ? `Additional direction: ${request.note}` : null,
    soundDirection(video),
    kind === 'image' ? CAMPAIGN_IMAGE_CLEAN : null,
  ]);
}
