import type { FeastMenuTheme, FeastRestaurant } from '../../shared/feast';
import type { AspectRatio, GenerationRequest, SocialBrief } from '../../shared/schemas';
import {
  socialAspectRatio,
  type SocialCameraMove,
  type SocialFormat,
  type SocialGoal,
  type SocialMusic,
  type SocialReferenceRole,
  type SocialStyle,
} from '../../shared/social';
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
 *
 * Varsayılan modellerde tek seferde istenen sonuç için (2026-11-28 itibarıyla resmî rehberler):
 * - Düzenleme: değişen tek şey söylenir, korunacaklar adıyla sayılır, sonda "geri kalanı aynı" denir.
 *   Seedream: https://fal.ai/learn/tools/how-to-use-seedream-5-0-pro-v2 ("name the single thing that changes,
 *   and say the rest stays"); GPT Image: https://developers.openai.com/api/docs/guides/image-prompting
 *   ("say “change only X” and list the details to preserve").
 * - Girdi görselleri numarası ve amacıyla anılır ("Identify each input by number and purpose", OpenAI).
 * - Metinden görselde önce konu, sonra kamera, sonra ışık ("Subject first", fal Seedream rehberi).
 * - ÇİFT TIRNAK YALNIZCA GÖRSELE YAZILACAK METİN İÇİNDİR: iki görsel modeli de tırnaklı metni çizilecek yazı
 *   olarak okur (Seedream: "Use double quotation marks for the text that needs to appear", BytePlus rehberi;
 *   OpenAI: "Put required wording in quotes"). Kampanya adı veya sahibin notları tırnaklanırsa model onları
 *   görsele yazar; bu yüzden yalnızca sosyal medya başlığı tırnaklanır.
 * - Görselden videoda (Kling) sahne değil yalnızca hareket anlatılır: https://blog.fal.ai/kling-3-0-prompting-guide
 *   ("focus on how the scene evolves from the image"); kısa cümleler, "The camera ..." biçiminde kamera dili
 *   (https://fal.ai/learn/tools/how-to-use-kling-3-0-pro).
 * - MiniMax H3 Max her zaman ses üretir ve fal ucunda kapatma alanı yoktur (https://fal.ai/minimax-h3-max:
 *   "Every generation comes back with synchronized audio"). Sesi yönlendirmek için prompt bir "Sound:" cümlesiyle
 *   biter (https://fal.ai/learn/tools/how-to-use-minimax-h3-max); köşeli parantezli kamera komutları
 *   kullanılmaz, H3 onları seslendirebilir. En-boy oranı prompt'a değil, model alanına yazılır.
 */

/** Kaynak fotoğraf yok: yemek adından ve açıklamasından sıfırdan üretim. Konu ilk cümlede ("Subject first"). */
const productCreate = (dish: string) =>
  `A real photograph of a single serving of ${dish} for a restaurant's digital menu, taken on location by a professional food photographer, not a digital render. The dish fills most of the frame, shot from a 45-degree angle with an 85mm lens at f/2.8, so the front of the dish is in crisp focus and the background falls softly out of focus. The food looks freshly cooked and genuinely edible, with honest textures such as uneven browning, char marks, crumbs, a natural sheen of oil or sauce and slightly irregular shapes, in natural colors and a realistic portion size`;

/**
 * Kaynak fotoğraf var (modele ilk görsel olarak gider): yemek aynı kalır, yalnızca sahne ve çekim kalitesi değişir.
 * "Image 1" diye anılır: referans eklendiğinde "the provided photo" hangi görsel olduğu belirsizleşiyordu.
 */
const PRODUCT_EDIT =
  "Edit Image 1, a photo of this restaurant's dish, into a professional photograph for its digital menu. Change only the surface, background, lighting and image quality. Keep the food from Image 1 exactly as it is: the same ingredients, portion size, plating, garnish, colors and proportions, so customers get the dish they see. The result looks like a real photograph by a professional food photographer, in sharp focus with natural colors and the food's own honest textures, never airbrushed, plastic or artificially perfect";

/** Düzenlemenin kapanış cümlesi: yazılmazsa model bahsedilmeyen her şeyi değiştirilebilir sayar (Seedream rehberi). */
const PRODUCT_EDIT_CLOSE = 'Everything about the food itself stays unchanged';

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
  /**
   * Model görsel alıyor mu (varsayılan: evet). Metinden video modelleri (ör. MiniMax H3) görselleri hiç almaz;
   * onlara "Image 1" demek modelin göremediği bir şeye atıf olur, bu yüzden referans adıyla anlatılır.
   */
  acceptsImages?: boolean;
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
    if (kind === 'Image' && media.acceptsImages === false) return null;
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
  // Modele hiçbir görsel gitmiyorsa (metinden video) "provided" denmez: öğeler adıyla istenir.
  if (tags.every((tag) => !tag)) return `Feature these items from the restaurant's menu: ${list}`;
  const hasImageReference = refs.some((ref) => ref.media && mediaKind(ref.mimeType) === 'Image');
  const source = media.hasSourceImage && hasImageReference ? `Image 1 is ${sourceLabel}. ` : '';
  // Menü ürününün fotoğrafı: amacı açıkça söylenir ("Identify each input by number and purpose", OpenAI rehberi).
  const dishTags = refs.flatMap((ref, i) => (ref.type === 'product' && tags[i] ? [tags[i]] : []));
  const dishes = dishTags.length
    ? `. ${listTags(dishTags)} ${dishTags.length > 1 ? "are photos of the restaurant's real dishes" : "is a photo of the restaurant's real dish"}: reproduce that food faithfully, with the same ingredients, plating and colors`
    : '';
  return `${source}The provided references, in order: ${list}${dishes}. Keep each referenced item recognisable`;
}

/** Ses üreten video modelleri için ses tarifi; ses istenmiyorsa ve model sessiz üretebiliyorsa null. */
function soundDirection(video: VideoPromptOptions | undefined): string | null {
  if (!video) return null;
  // Sesi kapatılamayan model (MiniMax H3): rastgele müzik veya konuşma yerine sakin ortam sesi istenir.
  if (!video.withAudio) {
    return video.alwaysAudio ? 'Sound: only quiet natural ambience from the scene, with no music, no spoken words and no voice-over' : null;
  }
  if (video.audioPrompt) return `Sound: ${video.audioPrompt}`;
  return 'Sound: natural ambience that matches the action, such as sizzling, pouring and gentle kitchen sounds, with soft background music. No spoken words, dialogue or voice-over';
}

export interface VideoPromptOptions {
  withAudio: boolean;
  audioPrompt?: string;
  /** Model sesi her zaman üretir ve kapatılamaz (config/models.ts, alwaysAudio) */
  alwaysAudio?: boolean;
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
  const dish = product.description ? `${product.name} (${product.description})` : product.name;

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
    hasSourceImage ? PRODUCT_EDIT : productCreate(dish),
    hasSourceImage ? `The dish is ${[product.name, product.description].filter(Boolean).join(': ')}` : null,
    restaurant.cuisine ? `It belongs to this cuisine: ${restaurant.cuisine}` : null,
    themePrompt(request.themeId, restaurant),
    referenceContext(references, referenceTags(references, media), media, sourceLabel),
    request.note ? `Additional direction: ${request.note}` : null,
    references.length > 0 ? PRODUCT_CLEAN_WITH_REFERENCES : PRODUCT_CLEAN,
    hasSourceImage ? PRODUCT_EDIT_CLOSE : null,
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
  /** Model görsel alıyor mu; almıyorsa referanslar "Image N" yerine adıyla anlatılır */
  acceptsImages?: boolean;
}): string {
  const { restaurant, campaign, request, kind, references = [], hasSourceImage = false } = opts;
  const media: PromptMediaContext = { hasSourceImage, modelKey: opts.modelKey, acceptsImages: opts.acceptsImages };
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
    // Görselden videoda sahneyi görsel taşır; Kling'e yalnızca hareket anlatılır.
    animatesImage ? null : `It is for the restaurant ${restaurant.name}${restaurant.cuisine ? `, which serves ${restaurant.cuisine}` : ''}`,
    // Tırnaksız: tırnaklı ad modele "bunu görsele yaz" der (dosya başındaki not).
    animatesImage ? null : `The campaign is about ${campaign.title}${campaign.description ? `: ${campaign.description}` : ''}`,
    // Görselden videoda sahneyi görsel belirler; tema cümlesi "kareyi aynen koru" talimatıyla çelişirdi.
    animatesImage ? null : themePrompt(request.themeId, restaurant),
    referenceContext(references, referenceTags(references, media), media, sourceLabel),
    request.note ? `Additional direction: ${request.note}` : null,
    soundDirection(video),
    kind === 'image' ? CAMPAIGN_IMAGE_CLEAN : null,
  ]);
}

// ---------------------------------------------------------------------------
// Sosyal medya (Instagram post / story / reels, reklam videosu)
// ---------------------------------------------------------------------------

/**
 * Restoran sahibi prompt yazmaz: sihirbazdaki seçimler aşağıdaki İngilizce parçalarla birleştirilir.
 * Kullanıcının Türkçe metinleri (başlık, vurgu, ek istek) tırnak içinde, çevrilmeden eklenir; başlık için
 * modele harf harf aynı yazması ve Türkçe karakterleri koruması açıkça söylenir.
 *
 * Video formatlarında akış iki aşamalıdır: önce aynı oranda bir kapak görseli (başlık + logo yazı gücü
 * yüksek görsel modelinde çizilir), sonra o kare image-to-video modeliyle canlandırılır. Video modelleri
 * Türkçe yazıyı bozduğu için yazı videoda sıfırdan istenmez, kapaktaki yazının sabit kalması istenir.
 */

const SOCIAL_FORMAT_PROMPT: Record<SocialFormat, (ratio: AspectRatio) => string> = {
  instagram_post: () =>
    'A scroll-stopping Instagram feed post for a restaurant in a 4:5 portrait frame, designed by a professional social media art director together with a food photographer. It reads as a polished advertising visual rather than a snapshot, with one strong focal point, a clear visual hierarchy and comfortable margins so nothing important is cut off in the profile grid',
  instagram_story: () =>
    "A full-screen vertical Instagram Story for a restaurant in a 9:16 frame, designed by a professional social media art director. The composition is built for a phone held upright, with the main subject in the middle of the frame and the top and bottom eighth kept free of text and key details, because the app's interface covers them",
  instagram_reels: () =>
    "The opening frame of a vertical Instagram Reels video for a restaurant in a 9:16 frame, designed by a professional social media art director. It works as an eye-catching cover, with the main subject in the middle of the frame and the top and bottom eighth kept free of text and key details, because the app's interface covers them",
  ad_video: (ratio) =>
    `The opening frame of a short social media video ad for a restaurant in a ${ratio} frame, styled like a high-end food commercial with one strong focal point and a clear visual hierarchy`,
};

const SOCIAL_REALISM =
  'All food looks like a real photograph: freshly made and genuinely appetising, with honest textures, natural colors and a realistic portion size, never a digital render, plastic or artificially perfect';

const SOCIAL_GOAL_PROMPT: Record<SocialGoal, string> = {
  product_promo:
    'Its goal is to promote a specific dish and make viewers crave it: the food is the hero, shown large and close, with mouth-watering detail',
  restaurant_promo:
    'Its goal is to introduce the restaurant itself: it conveys the atmosphere, hospitality and experience of eating there, with the food shown as part of an inviting scene',
  new_product:
    'Its goal is to announce a new item on the menu: the new item is presented as an exciting launch, clearly the star of the frame, with a fresh sense of novelty and anticipation',
  brand_awareness:
    "Its goal is brand awareness: it makes the restaurant's identity instantly recognisable and memorable through a distinctive, consistent look, its colors and its personality",
  special_day:
    'Its goal is to celebrate a special day or holiday: a festive yet tasteful mood with subtle celebratory details that fit the occasion, while the food stays at the centre',
};

const SOCIAL_STYLE_PROMPT: Record<SocialStyle, { look: string; type: string; pace: string }> = {
  cinematic: {
    look: 'The look is cinematic and striking: dramatic directional light with deep shadows and glowing highlights, rich contrast, shallow depth of field and a film-like color grade',
    type: 'bold, condensed display type',
    pace: 'slow, dramatic pacing',
  },
  minimal: {
    look: 'The look is modern and minimalist: a clean, uncluttered composition with generous negative space, soft even light, a restrained palette of two or three colors and simple geometric shapes',
    type: 'clean, modern sans-serif type',
    pace: 'calm, smooth pacing',
  },
  playful: {
    look: 'The look is fun and energetic: bright, saturated colors, a bold and dynamic composition with playful angles, lively props and a cheerful, youthful mood',
    type: 'bold, rounded, playful type',
    pace: 'lively, energetic pacing',
  },
  premium: {
    look: 'The look is premium and elegant: refined fine-dining styling, warm low-key light, dark stone or marble surfaces, subtle gold or muted accents and a calm, luxurious mood',
    type: 'elegant serif type with generous letter spacing',
    pace: 'slow, graceful pacing',
  },
  traditional: {
    look: 'The look is traditional and warm: rustic wooden tables, handmade ceramics and copperware, soft natural daylight and a homely, sincere atmosphere that feels like a family kitchen',
    type: 'warm, classic type with a handcrafted feel',
    pace: 'warm, unhurried pacing',
  },
};

/** Kling'in kamera dili: "The camera slowly pushes toward the subject." biçiminde düz cümleler (kling.ai rehberi). */
const SOCIAL_CAMERA_PROMPT: Record<SocialCameraMove, string> = {
  auto: 'The camera slowly pushes in toward the food',
  push_in: 'The camera slowly and smoothly pushes in toward the food',
  orbit: 'The camera slowly arcs part of the way around the dish',
  pan: 'The camera pans slowly and smoothly across the scene',
  tracking: 'The camera tracks smoothly sideways past the table',
  static: 'The camera stays completely still; only the scene itself moves',
};

/** Ses tarifi; hem native sesli modellerin prompt'una hem de ayrı ses modeline (audioPrompt) gider. */
export const SOCIAL_MUSIC_PROMPT: Record<Exclude<SocialMusic, 'none'>, string> = {
  upbeat: 'upbeat, modern background music with a light, catchy beat, mixed with soft food sounds',
  calm: 'calm, soft acoustic background music, mixed with gentle food sounds',
  cinematic: 'a cinematic orchestral background score that builds gently, mixed with subtle food sounds',
  traditional: 'warm traditional Turkish instrumental music with oud and saz, mixed with gentle food sounds',
  ambient: 'natural ambience only, such as sizzling, pouring and gentle restaurant chatter, with no music',
};

/** Sosyal medya videoları için negatif prompt: varsayılandan farklı olarak kapaktaki yazı/logo yasaklanmaz. */
export const SOCIAL_NEGATIVE_PROMPT =
  'blurry, low resolution, distorted or melting food, morphing shapes, flickering, jump cuts, warped, changing or misspelled text, distorted logo, cartoon style, CGI, 3D render, oversaturated colors, airbrushed or plastic-looking food';

export interface SocialReference extends ResolvedReference {
  role: SocialReferenceRole;
}

/** Aynı roldeki görseller tek cümlede anlatılır: "Image 1 and Image 2 are photos of...". */
function listTags(tags: string[]): string {
  return tags.length <= 1 ? (tags[0] ?? '') : `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}`;
}

function socialReferenceContext(refs: SocialReference[], asMedia: boolean): string[] {
  const tags = asMedia ? referenceTags(refs, {}) : refs.map(() => null);
  const byRole = new Map<SocialReferenceRole, string[]>();
  const textDishes: string[] = [];
  refs.forEach((ref, i) => {
    const tag = tags[i];
    if (!tag) {
      // Fotoğrafı olmayan (veya modele gönderilemeyen) menü ürünü adıyla anlatılır; yüklenen dosyanın adı anlamsızdır.
      if (ref.type === 'product') textDishes.push(ref.description ? `${ref.label} (${ref.description})` : ref.label);
      return;
    }
    // Menüden seçilen ürünün adı modele yardımcı olur: "Image 1 (Adana Kebap)".
    byRole.set(ref.role, [...(byRole.get(ref.role) ?? []), ref.type === 'product' ? `${tag} (${ref.label})` : tag]);
  });

  const sentences: string[] = [];
  const add = (role: SocialReferenceRole, one: string, many: string, rest: string) => {
    const list = byRole.get(role);
    if (list?.length) sentences.push(`${listTags(list)} ${list.length > 1 ? many : one} ${rest}`);
  };
  add(
    'product',
    "is a photo of the restaurant's real dish:",
    "are photos of the restaurant's real dishes:",
    'reproduce this exact food faithfully, with the same ingredients, plating and colors, as the hero of the image',
  );
  add(
    'logo',
    "is the restaurant's logo:",
    "show the restaurant's logo:",
    'place it once, small and clean, in a corner or next to the headline, reproducing its exact shape, colors and lettering without redrawing or distorting it',
  );
  add(
    'venue',
    "shows the restaurant's real venue:",
    "show the restaurant's real venue:",
    'use its interior, materials, lighting and atmosphere as the setting',
  );
  add('brand', 'is a brand design reference:', 'are brand design references:', 'match the color palette, graphic style and typographic mood without copying the content');
  if (textDishes.length) sentences.push(`Feature these dishes from the menu: ${textDishes.join('; ')}`);
  return sentences;
}

function brandColors(theme: FeastMenuTheme): string | null {
  const colors = [theme.primaryColor, theme.secondaryColor].filter(Boolean).join(' and ');
  return colors ? `Where it fits, the palette echoes the restaurant's brand colors (${colors})` : null;
}

/** Görsele yazılacak başlık tırnakla sarılır; içindeki çift tırnak, sınırları bozmasın diye tek tırnağa çevrilir. */
const quote = (text: string) => `"${text.replace(/"/g, "'")}"`;
/** Görsele yazılmayacak kullanıcı metni: çift tırnak kalmaz, yoksa model onu da yazı olarak çizebilir. */
const unquoted = (text: string) => text.replace(/"/g, "'");

function headlineDirection(headline: string | undefined, style: SocialStyle, hasLogo: boolean): string {
  if (!headline) {
    return `The image contains no text, letters or numbers${hasLogo ? ' apart from the provided logo' : ', and no logos or watermarks'}`;
  }
  return join([
    `Typography: the image includes exactly this text, written in Turkish: ${quote(headline)}`,
    'Render it exactly once and copy it character for character, keeping every Turkish letter such as ç, ğ, ı, İ, ö, ş and ü, and do not translate, shorten or rephrase it',
    `Set it in ${SOCIAL_STYLE_PROMPT[style].type}, large, legible and high-contrast, in a clean area of the frame that does not cover the food`,
    'Add no other words, prices, slogans or placeholder text',
  ]);
}

export function buildSocialPrompt(opts: {
  restaurant: FeastRestaurant;
  brief: SocialBrief;
  output: 'image' | 'video';
  /** Rolleriyle birlikte, sihirbazdaki sırayla */
  references: SocialReference[];
  /** Referans görseller modele gönderiliyor mu (değilse yalnızca menü ürünlerinin adları kullanılır) */
  referencesAsMedia: boolean;
  /** Video, kapak görselinden canlandırılıyor mu (image-to-video) */
  animatesImage: boolean;
}): string {
  const { restaurant, brief, output, references } = opts;
  const style = SOCIAL_STYLE_PROMPT[brief.style];
  const ratio = socialAspectRatio(brief.format, brief.adRatio);
  const owner = [
    brief.highlight
      ? `Put the spotlight on this product or feature, which the owner described in Turkish (a description, not text to show): ${unquoted(brief.highlight)}`
      : null,
    brief.extra ? `Additional request from the owner, in Turkish (a request, not text to show): ${unquoted(brief.extra)}` : null,
  ];
  const venue = `It is for the restaurant ${restaurant.name}${restaurant.cuisine ? `, which serves ${restaurant.cuisine}` : ''}`;

  if (output === 'image') {
    const hasLogo = opts.referencesAsMedia && references.some((ref) => ref.role === 'logo' && ref.media);
    return join([
      SOCIAL_FORMAT_PROMPT[brief.format](ratio),
      venue,
      SOCIAL_GOAL_PROMPT[brief.goal],
      style.look,
      SOCIAL_REALISM,
      brandColors(restaurant.menuTheme),
      ...socialReferenceContext(references, opts.referencesAsMedia),
      ...owner,
      headlineDirection(brief.headline, brief.style, hasLogo),
    ]);
  }

  const video = brief.video ?? { durationSec: 5, camera: 'auto' as const, music: 'upbeat' as const };
  const kindLabel = brief.format === 'ad_video' ? 'social media video ad' : 'vertical Instagram Reels video';
  // Kısa cümleler ve fiiller: Kling rehberi ("Short, punchy sentences", "The model needs verbs").
  const motion = join([
    SOCIAL_CAMERA_PROMPT[video.camera],
    `The video has ${style.pace}`,
    'Steam rises, sauce glistens and the food moves naturally with realistic physics',
    'It is one continuous shot with no cuts',
  ]);
  const sound = video.music === 'none' ? null : `Sound: ${SOCIAL_MUSIC_PROMPT[video.music]}. No spoken words, dialogue or voice-over`;

  if (opts.animatesImage) {
    // Görünümü kapak belirler: stil/referans cümleleri "kareyi aynen koru" talimatıyla çelişirdi.
    return join([
      `Animate the provided image into a ${video.durationSec}-second ${kindLabel} for a restaurant, with the polish of a high-end food commercial`,
      'Keep the composition, the food, the colors and any logo or text exactly as they are in the image; text and logo stay sharp, still and perfectly legible for the whole clip, and only the scene around them comes alive',
      // Amaç cümlesi (sahne tarifi) burada yok: görselden videoda yalnızca hareket anlatılır.
      motion,
      ...owner,
      sound,
    ]);
  }

  return join([
    // Oran prompt'ta değil, modelin aspect_ratio alanında.
    `A ${video.durationSec}-second ${kindLabel} for a restaurant that looks like real footage shot on a cinema camera, with natural light and true-to-life food textures`,
    venue,
    SOCIAL_GOAL_PROMPT[brief.goal],
    style.look,
    brandColors(restaurant.menuTheme),
    ...socialReferenceContext(references, opts.referencesAsMedia),
    motion,
    ...owner,
    'No on-screen text, subtitles or watermarks',
    sound,
  ]);
}
