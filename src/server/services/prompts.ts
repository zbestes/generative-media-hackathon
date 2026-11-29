import type { FeastMenuTheme, FeastRestaurant } from '../../shared/feast';
import {
  brandingMenuLines,
  brandingUsesFreeText,
  type BrandingItem,
  type BrandingReferenceRole,
  type BrandingStyle,
} from '../../shared/branding';
import type { AspectRatio, BrandingBrief, GenerationRequest, ProductGenerationRequest, SocialBrief } from '../../shared/schemas';
import {
  isSocialVideoFormat,
  socialAspectRatio,
  type SocialAnimation,
  type SocialCameraMove,
  type SocialCast,
  type SocialEdit,
  type SocialFormat,
  type SocialGoal,
  type SocialMusic,
  type SocialOccasion,
  type SocialReferenceRole,
  type SocialStyle,
} from '../../shared/social';
import { getTheme, type ThemeId } from '../../shared/themes';
import { HOOKS, type HookType } from '../../shared/hooks';
import type { Campaign, CampaignConcept, Product, ResolvedReference } from '../db/schema';
import { colorNames } from '../lib/color-name';
import type { CreativePlan } from './creative-plan.service';
import { namedColor } from './color-names';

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
 * - Ses tarifi prompt'un sonunda tek bir "Sound:" cümlesidir (https://fal.ai/learn/tools/how-to-use-minimax-h3-max).
 *   MiniMax H3 Max text-to-video ucu ses üretmez (2026-11-28 canlı denemede ses izi -90 dB); ses için
 *   reference-to-video ucu veya FAL_MODEL_VIDEO_AUDIO kullanılır.
 */

/** Kaynak fotoğraf yok: yemek adından ve açıklamasından sıfırdan üretim. Konu ilk cümlede ("Subject first"). */
const productCreate = (dish: string) =>
  `A real photograph of a single serving of ${dish} for a restaurant's digital menu, taken on location by a professional food photographer, not a digital render. The dish fills most of the frame, shot from a 45-degree angle with an 85mm lens at f/2.8, so the front of the dish is in crisp focus and the background falls softly out of focus. The food looks freshly cooked and genuinely edible, with honest textures such as uneven browning, char marks, crumbs, a natural sheen of oil or sauce and slightly irregular shapes, in natural colors and a realistic portion size`;

/**
 * Kaynak fotoğraf var (modele ilk görsel olarak gider): yemek aynı kalır, yalnızca sahne ve çekim kalitesi değişir.
 * "Image 1" diye anılır: referans eklendiğinde "the provided photo" hangi görsel olduğu belirsizleşiyordu.
 * `newPlate`: tema kendi tabağını tarif ediyor (fine dining); tabak değişebilir, yemek ve dizilişi değişmez.
 */
const productEdit = (newPlate: boolean) =>
  [
    "Edit Image 1, a photo of this restaurant's dish, into a professional photograph for its digital menu.",
    newPlate
      ? 'Change only the plate, surface, background, lighting and image quality, moving the food onto the plate described below.'
      : 'Change only the surface, background, lighting and image quality.',
    `Keep the food from Image 1 exactly as it is: the same ingredients, portion size, ${newPlate ? 'arrangement' : 'plating'}, garnish, colors and proportions, so customers get the dish they see.`,
    "The result looks like a real photograph by a professional food photographer, in sharp focus with natural colors and the food's own honest textures, never airbrushed, plastic or artificially perfect",
  ].join(' ');

/**
 * Düzenlemede yemek sahneye tek bir kamera açısıyla oturur: kaynak fotoğraf tepeden, sahne yandan görülüyorsa
 * aynı yemek sahnenin açısından gösterilir; kesilip arka plana yapıştırılmış gibi durmaz.
 */
const PRODUCT_EDIT_PERSPECTIVE =
  "The whole photograph is taken from one consistent camera angle, and the dish sits naturally on the surface in that same perspective, with matching scale, contact shadows and reflections. If Image 1 was shot from a different angle than the scene, for example from straight above while the table is seen from a lower side angle, show the same dish from the scene's angle as if it had been photographed there, never as a flat cut-out pasted onto the background";

/** Düzenlemenin kapanış cümlesi: yazılmazsa model bahsedilmeyen her şeyi değiştirilebilir sayar (Seedream rehberi). */
const PRODUCT_EDIT_CLOSE = 'Everything about the food itself stays unchanged';

const PRODUCT_CLEAN = 'The image shows only the dish and its setting, with no text, captions, logos, watermarks, hands or people';
/** Referans bırakıldıysa (ör. logo) onları yasaklamamak için yalnızca sonradan eklenen yazılar dışlanır. */
const PRODUCT_CLEAN_WITH_REFERENCES = 'Add no captions, watermarks, hands or people beyond what the references show';
/** Logo verildiyse: logo yalnızca doğal bir yerde olabilir, başka yazı ve kişi yoktur. */
const PRODUCT_CLEAN_WITH_LOGO = 'Other than the logo where it fits, the image shows no text, captions, watermarks, hands or people';

/**
 * Restoran fotoğrafları verildiyse sahneyi restoranın kendi ortamı kurar (tema değil): yemek o restoranda bir
 * masada çekilmiş gibi görünür; fotoğraf düz bir arka plan olarak yapıştırılmaz, birebir kopyalanmaz.
 * Önceki sürüm temanın tam sahne tarifini koruyup restoranı yalnızca yasaklarla anlatıyordu; model restoranı yok sayıyordu.
 */
const venueSetting = (tags: string[]) => {
  const many = tags.length > 1;
  return `${listTags(tags)} ${many ? 'are photos' : 'is a photo'} of the restaurant's own dining room, and the setting comes from ${many ? 'them' : 'it'}: photograph the dish as if it is served at a table inside this restaurant, on the same kind of table surface and with the same materials, colors and light that ${many ? 'these photos' : 'this photo'} show, while the room falls softly out of focus behind the plate so its atmosphere is unmistakable. Build a new, natural shot in that space rather than pasting the photo in as a flat backdrop or copying it exactly`;
};

/** Restoran fotoğrafı varken tema ikinci plandadır: yalnızca ışık ve renk işlemeyi o yöne yaklaştırır. */
const themeAsSecondary = (themeId: ThemeId) =>
  `As a secondary style, lean the light and color grading towards ${getTheme(themeId).mood}, while the restaurant's own surfaces, materials and colors stay as they are`;

/**
 * Logo: yalnızca sahnede zaten doğal olarak bulunan uygun bir nesne varsa, o nesneye basılı/kazınmış gibi konur.
 * Logo için nesne eklenmez; masa, duvar, arka plan ve yiyecek gibi yerler yasaktır; uygun yer yoksa hiç konmaz.
 */
const logoDirection = (tag: string) =>
  `${tag} is the restaurant's logo. Use it only if the scene already contains an item where a logo would naturally be printed, such as the rim of the plate, a glass or cup, or a paper napkin: then reproduce the logo faithfully, small and subtle, on that one item, following its shape, texture and light like a real print or engraving. Do not add any object just to carry the logo. If no such item fits the scene naturally, leave the logo out completely. Never place the logo on the table, the wall, the background or the food, and never as a floating overlay, sticker or watermark`;

const CAMPAIGN_IMAGE_BASE =
  'A promotional visual for a restaurant campaign, composed for social media and shot like a real editorial food photograph rather than a digital render. The food is the hero: freshly made and genuinely appetizing, with honest textures, realistic colors and natural light, and one calm, uncluttered area of background left free so a headline can be added later';

// Görsel modelleri Türkçe metni sıkça bozuk yazar; başlık arayüzde ayrıca eklenir.
const CAMPAIGN_IMAGE_CLEAN = 'Do not render any text, letters, numbers or logos in the image';

/** Konseptli kampanya görselinde yemeğin aynen korunması ve sondaki kısıtlar (yemek reklamında porsiyon dürüstlüğü). */
const CAMPAIGN_KEEP_DISHES =
  'Reproduce each dish exactly as in its reference photo: same ingredients, garnish, sauce, piece count, portion size, plate shape and color. Do not add, remove or restyle any food';
const CAMPAIGN_CONSTRAINTS = 'No extra dishes, garnish or loose ingredients, no menus or labels, no faces; photoreal commercial food photography';

// ---------------------------------------------------------------------------
// Video yönetimi: bir yemek reklamı yönetmeninin çekim notu gibi
// ---------------------------------------------------------------------------

/**
 * Video ilkeleri (fal'ın restoran videosu önerileri):
 * - Tek fotoğrafı yavaşça canlandırmak durağan görünür; yemek, mekân ve kişi referansları aynı sahneye konur
 *   (reference-to-video) ve sahne fiillerle anlatılır: biri yemeği alır, böler, ısırır, paylaşır.
 * - Her çekim tek bir aksiyon ve tek bir kamera talimatıdır; 10 saniyelik videoda iki kısa çekim hızlı bir kesmeyle bağlanır.
 * - Video modelleri yazıyı güvenilir çizemez: videoda hiçbir yazı, logo veya filigran istenmez
 *   (sosyal medyada başlık ayrı kapak görseline yazılır).
 * - Kamera "The camera ..." biçiminde düz cümledir ve hareketin nereden başlayıp nerede bittiğini söyler: Kling uzun
 *   çekimlerde "the camera's relationship to the subject is clearly defined" olunca iyi sonuç verir
 *   (https://blog.fal.ai/kling-3-0-prompting-guide, https://kling.ai/blog/kling-ai-prompt-guide). Cümleler kısa ve
 *   somuttur: "a specific noun and a specific verb survive to the render" (https://fal.ai/learn/tools/how-to-use-minimax-h3-max).
 * - Köşeli parantezli kamera komutu kullanılmaz (H3 onları seslendirebilir); en-boy oranı prompt'ta değil model alanındadır.
 */
/**
 * Yapay zekâ görünümünü önleyen gerçeklik cümlesi (2026-11-28 araştırması): kaynağı belli olmayan düz ışık, ağırlıksız
 * hareket ve plastik yüzeyler en bilinen işaretlerdir ("Light without a named source tends to flatten a scene",
 * "Motion that doesn't carry weight reads as animated", https://higgsfield.ai/blog/ai-video-look-real-2026); telefon
 * görünümü için "slight handheld shake", "available light only", "natural imperfections"
 * (https://lumalabs.ai/news/ugc-style-ai-video-prompts). "stretching cheese" yok: peyniri olmayan yemeğe peynir ekletiyordu.
 */
const VIDEO_REALISM =
  "It looks like real creator footage, never a polished render: real people with natural skin texture and unposed hands; food with real weight, so sauce drips, fillings sag and crumbs fall; uneven char, matte crusts and a few crumbs on the table; light from real, named sources such as the window and warm pendant lamps, with mixed colour temperature; a fine film grain and natural motion blur on fast moves";

const VIDEO_NO_TEXT = 'No on-screen text, captions, subtitles, logos or watermarks anywhere in the video';

/**
 * İçerik üreticisi senaryosu: kanca, gelişme, kapanış. Kısa video platformları kancanın ve ürünün ilk saniyelerde
 * görünmesini önerir (TikTok: "Hook + Key Message + CTA", en yüksek tıklanan videoların çoğu ürünü ilk üç saniyede
 * gösterir, https://ads.tiktok.com/business/creativecenter/quicktok/online/creative-tips-for-food-and-Beverage/pc/en;
 * Meta: "Great Reels nail the hook within the first few seconds"). Videoda yazı olmadığı için çağrı (CTA) yerine son
 * saniye yemekte sabit kalır; başlık kapakta ya da paylaşırken eklenir.
 */
interface VideoScenario {
  /** İlk saniyedeki duyusal an: yemek hemen hareketle görünür */
  hook: string;
  /** 10 saniyelik videoda ortadaki çekim: hazırlık, doku, mekân */
  build: string;
  /** Kapanış: insanlar ve yemek, sonra yemekte sabitlenen kare */
  payoff: string;
}

/**
 * 5 sn: tek aksiyonlu tek çekim (her çekimde tek aksiyon ilkesi), kanca ilk saniyede, sonda yemekte sabit kare.
 * 8 sn ve üstü: hızlı kesmelerle üç çekim (kanca, gelişme, kapanış).
 */
/** Trend kancası senaryonun ilk saniyesinin yerine geçer; gelişme ve kapanış senaryodan kalır. */
function withHook(scenario: VideoScenario, hookType: HookType | undefined): VideoScenario {
  return hookType ? { ...scenario, hook: HOOKS[hookType].videoHook } : scenario;
}

function videoStory(durationSec: number | undefined, scenario: VideoScenario): string {
  if ((durationSec ?? 5) >= 8) {
    return join([
      "Three quick shots joined by fast cuts, built like a food creator's Reel",
      `Shot 1, the hook, fills the first two seconds: ${scenario.hook}`,
      `Shot 2: ${scenario.build}`,
      `Shot 3, the payoff: ${scenario.payoff}`,
      'The final second holds steady on a close-up of the food',
    ]);
  }
  return join([
    "One continuous shot built like a food creator's Reel",
    `The hook happens in the very first second: ${scenario.hook}`,
    'The shot ends by settling on a steady close-up of the food',
  ]);
}

const CAMPAIGN_VIDEO_BASE =
  'A short, scroll-stopping promotional video for a restaurant campaign that looks like real footage filmed on location, not an animated still photo. The scene is alive: people interact with the food and the camera moves with purpose';

const CAMPAIGN_VIDEO_SCENARIO: VideoScenario = {
  hook: 'a hand reaches in and lifts the featured dish towards the camera, sauce glistening and steam rising, filmed handheld up close with a slight natural shake',
  build: 'a quick whip pan to the grill, where the same dish sizzles and is finished by fast, confident hands',
  payoff: 'friends at a restaurant table share the dish; one of them takes a bite and smiles at the others',
};

/** Görselden video (image-to-video modeli seçildiyse): görünümü görsel belirler, prompt aksiyonu anlatır. */
const CAMPAIGN_VIDEO_FROM_IMAGE =
  'Animate the provided image into a short promotional video for a restaurant campaign. Keep the food, plating and colors as they are in the image, but bring the scene to life with a clear action rather than only a slow zoom: a hand enters the frame to lift, tear or share the food, filmed with a dynamic handheld camera, in a single continuous shot';

type CameraMove = Exclude<SocialCameraMove, 'auto'>;

const VIDEO_CAMERA: Record<CameraMove, string> = {
  handheld: "The camera is handheld like a phone in a guest's hand, with a slight natural shake, staying close to the food and the action",
  push_in: 'The camera starts on a medium shot of the dish at a low 30-degree angle and smoothly pushes in to a tight close-up of its most appetising detail',
  orbit: 'The camera arcs about a quarter of the way around the dish at table height, keeping the food centred in the frame',
  pan: 'The camera pans smoothly from left to right across the table and settles on the dish',
  tracking: 'The camera glides sideways on a gimbal past the table, keeping the dish in the centre of the frame',
  static: 'The camera stays locked off on a tripod; all the movement is in the scene itself',
};

/**
 * Yazı/logo taşıyan kapaktan videoda kamera az hareket eder: dönme veya derin yaklaşma yazıyı kadrajdan çıkarır ya da
 * perspektifle büker. Hareketsiz kalacak öğe açıkça söylenir ("Tell it what moves, what stays still",
 * https://fal.ai/learn/tools/how-to-use-kling-3-0-pro).
 */
const VIDEO_CAMERA_WITH_OVERLAY: Record<CameraMove, string> = {
  handheld: 'The camera holds almost still with only a faint handheld sway, so the whole frame, including the text and logo, stays inside the shot',
  push_in: 'The camera makes a very slow, subtle push-in, moving only slightly so the whole frame, including the text and logo, stays inside the shot',
  orbit: 'The camera drifts very slightly sideways, a hint of parallax rather than a full orbit, so the text and logo stay flat, upright and fully inside the shot',
  pan: 'The camera drifts very slightly from left to right, so the text and logo stay fully inside the shot',
  tracking: 'The camera drifts very slightly sideways, so the text and logo stay fully inside the shot',
  static: 'The camera stays locked off on a tripod for the whole shot',
};

const VIDEO_FOCUS_AND_LIGHT = 'Focus follows the food and the action, and the light, colors and white balance stay consistent throughout';

/** Kareden başlayan videoda netlik ve ışık korunur: sığ alan derinliği istemek yazılı kapağı bulanıklaştırırdı. */
const VIDEO_LIGHT_LOCK = 'The light, colors, sharpness and white balance stay the same as in the image from the first frame to the last';

/** Yalnızca negatif prompt alanı olan modellere (video) gönderilir. */
export const DEFAULT_NEGATIVE_PROMPT =
  'blurry, low resolution, distorted or melting food, morphing shapes, flickering, jump cuts, on-screen text, subtitles, watermark, logo, cartoon style, CGI, 3D render, oversaturated colors, airbrushed or plastic-looking food, studio lighting, staged perfection, too-clean surfaces, gimbal-smooth camera';

export function themePrompt(themeId: ThemeId): string {
  return getTheme(themeId).prompt;
}

function fillTemplate(template: string, vars: Record<string, string | null | undefined>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => vars[key] ?? '');
}

/** Parçaları cümle cümle birleştirir; sonu zaten noktalama ile biten parçaya ikinci nokta eklenmez. */
/** Görsel promptlarında restoran adı yazılmaz (modeller görsele basıyor); yalnızca mutfak türü bağlam olarak verilir. */
function cuisineLine(restaurant: FeastRestaurant): string | null {
  return restaurant.cuisine ? `The restaurant serves ${restaurant.cuisine}` : null;
}

/** Dinamik planın (creative-plan.service) yemek ve salon tarifi; plan yoksa boş. */
function planDetails(plan: CreativePlan | null | undefined, hasVenue: boolean): Array<string | null> {
  return [plan?.dish ? `The food: ${plan.dish}` : null, hasVenue && plan?.setting ? `The dining room: ${plan.setting}` : null];
}

/** Plan, senaryonun boş bıraktığı yerleri bu yemeğe özel aksiyonlarla doldurur; trend kancası (withHook) yine öncelikli. */
function planScenario(plan: CreativePlan | null | undefined, fallback: VideoScenario): VideoScenario {
  const planned = plan?.videoScenario;
  return planned ? { hook: planned.hook || fallback.hook, build: planned.build || fallback.build, payoff: planned.payoff || fallback.payoff } : fallback;
}

/** Sahibin notu: plan onu İngilizce görsel yönergeye çevirdiyse o, yoksa verilen Türkçe satırlar. */
function ownerLines(plan: CreativePlan | null | undefined, fallback: Array<string | null>): Array<string | null> {
  return plan?.ownerDirection ? [`The owner's request: ${plan.ownerDirection}`] : fallback;
}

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

/** Sesi kendisi üreten video modelleri için ses tarifi; ses istenmiyorsa null. */
function soundDirection(video: VideoPromptOptions | undefined): string | null {
  if (!video?.withAudio) return null;
  if (video.audioPrompt) return `Sound: ${video.audioPrompt}`;
  return 'Sound: natural ambience that matches the action, such as sizzling, pouring and gentle kitchen sounds, with soft background music. No spoken words, dialogue or voice-over';
}

export interface VideoPromptOptions {
  withAudio: boolean;
  audioPrompt?: string;
  durationSec?: number;
}

function advancedPrompt(
  request: Extract<GenerationRequest, { mode: 'advanced' }>,
  vars: Record<string, string | null | undefined>,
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
    request.themeId ? themePrompt(request.themeId) : null,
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
  request: ProductGenerationRequest;
  references?: ResolvedReference[];
  /** Modele ürünün kaynak fotoğrafı gönderiliyor mu (düzenleme) yoksa sıfırdan mı üretiliyor */
  hasSourceImage?: boolean;
  modelKey?: string;
}): string {
  const { restaurant, product, request, references = [], hasSourceImage = false } = opts;
  const media: PromptMediaContext = { hasSourceImage, modelKey: opts.modelKey };
  const sourceLabel = "the dish's own photo";
  const dish = product.description ? `${product.name} (${product.description})` : product.name;

  // Etiketler tüm görsellerin modele gidiş sırasıyla hesaplanır; sonra role göre ayrılır.
  const tags = referenceTags(references, media);
  const tagsFor = (role: ResolvedReference['menuRole']) =>
    references.flatMap((ref, i) => (ref.menuRole === role && tags[i] ? [tags[i]] : []));
  const general = references.flatMap((ref, i) => (ref.menuRole ? [] : [{ ref, tag: tags[i] ?? null }]));
  const venueTags = tagsFor('venue');
  const [logoTag] = tagsFor('logo');
  // Kaynak fotoğraf, yalnızca restoran görseli/logo da gittiğinde ayrıca tanıtılır (referans bloğu yoksa).
  const introduceSource = hasSourceImage && general.length === 0 && (venueTags.length > 0 || Boolean(logoTag));

  // Restoran fotoğrafı varsa sahneyi o kurar ve tema yalnızca ışık/renk havası olur; yoksa sahneyi tema kurar.
  const venueLed = venueTags.length > 0;

  return join([
    // Restoranın ortamı esasken tema tabağı değiştirmez (fine dining porseleni restoran sahnesinde dayatılmaz).
    hasSourceImage ? productEdit(!venueLed && Boolean(getTheme(request.themeId).replacesPlate)) : productCreate(dish),
    hasSourceImage ? `The dish is ${[product.name, product.description].filter(Boolean).join(': ')}` : null,
    restaurant.cuisine ? `It belongs to this cuisine: ${restaurant.cuisine}` : null,
    introduceSource ? `Image 1 is ${sourceLabel}` : null,
    venueLed ? venueSetting(venueTags) : themePrompt(request.themeId),
    venueLed ? themeAsSecondary(request.themeId) : null,
    // Sahne tarif edildikten hemen sonra: yemeğin duruşu sahnenin kamera açısına uyar.
    hasSourceImage ? PRODUCT_EDIT_PERSPECTIVE : null,
    referenceContext(
      general.map((item) => item.ref),
      general.map((item) => item.tag),
      media,
      sourceLabel,
    ),
    logoTag ? logoDirection(logoTag) : null,
    general.length > 0 ? PRODUCT_CLEAN_WITH_REFERENCES : logoTag ? PRODUCT_CLEAN_WITH_LOGO : PRODUCT_CLEAN,
    hasSourceImage ? PRODUCT_EDIT_CLOSE : null,
  ]);
}

/** Art director konseptinin prompt cümlesi (tırnaksız; konsept metni zaten temizlenmiş gelir). */
export function conceptDirection(concept: CampaignConcept): string {
  return `Art direction, ${concept.name}: ${concept.scene}. Campaign cue that must read at thumbnail size: ${concept.cue}. Light: ${concept.light}. Camera: ${concept.camera}. Keep ${concept.headlineSpace} calm, even-toned and free of food for a headline added later`;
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
  /** Trend hattının bu amaç için seçtiği kanca (services/trends); verilmezse senaryonun kendi kancası */
  hookType?: HookType;
  /** Art director'ın bu görsel için konsepti (services/campaign-creative.service); yoksa yalnızca tema */
  concept?: CampaignConcept | null;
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
      references,
      media,
      sourceLabel,
      video,
    );
  }

  const venue = `It is for the restaurant ${restaurant.name}${restaurant.cuisine ? `, which serves ${restaurant.cuisine}` : ''}`;
  // Tırnaksız: tırnaklı ad modele "bunu görsele yaz" der (dosya başındaki not).
  const about = `The campaign is about ${campaign.title}${campaign.description ? `: ${campaign.description}` : ''}`;
  const refs = referenceContext(references, referenceTags(references, media), media, sourceLabel);
  const note = request.note ? `Additional direction: ${request.note}` : null;

  if (kind === 'image') {
    if (opts.concept) {
      // Art director yolu, fal Agent'ın GPT Image edit sırası (2026-11-28): referans rolleri önce, sonra yemeği aynen
      // koruma, sahne/kamera/ışık (konsept), en sonda tekrar edilen kısıtlar.
      return join([
        refs,
        CAMPAIGN_KEEP_DISHES,
        CAMPAIGN_IMAGE_BASE,
        venue,
        about,
        themePrompt(request.themeId),
        conceptDirection(opts.concept),
        note,
        CAMPAIGN_IMAGE_CLEAN,
        CAMPAIGN_CONSTRAINTS,
      ]);
    }
    return join([CAMPAIGN_IMAGE_BASE, venue, about, themePrompt(request.themeId), refs, note, CAMPAIGN_IMAGE_CLEAN]);
  }

  if (animatesImage) {
    // Görselden video (Kling): sahneyi görsel taşır, yalnızca hareket anlatılır; tema ve restoran cümleleri
    // "kareyi aynen koru" talimatıyla çelişirdi.
    return join([
      CAMPAIGN_VIDEO_FROM_IMAGE,
      VIDEO_LIGHT_LOCK,
      refs,
      VIDEO_REALISM,
      note,
      VIDEO_NO_TEXT,
      soundDirection(video),
    ]);
  }

  // Görsel almayan model yemeği yalnızca adından çizer ve yöresel yemekleri tanıdık bir benzeriyle değiştirebilir
  // (2026-11-28 canlı deneme: "Lahmacun" MiniMax H3 Max'te peynirli pizzaya döndü). Geleneksel hâli açıkça istenir.
  const namedDishes = opts.acceptsImages === false && references.some((ref) => ref.type === 'product');
  const authentic = namedDishes
    ? `Each dish looks exactly as it is traditionally made and served${restaurant.cuisine ? ` in ${restaurant.cuisine} cuisine` : ''}, with only the ingredients its name and description imply; it is never swapped for a more familiar look-alike dish and gets no extra toppings such as melted cheese`
    : null;

  // Metinden video: kahraman çekim ve yemekler önce, sonra sahne, kamera, ışık, yasaklar ve ses.
  return join([
    CAMPAIGN_VIDEO_BASE,
    refs,
    authentic,
    venue,
    about,
    themePrompt(request.themeId),
    videoStory(video?.durationSec, withHook(CAMPAIGN_VIDEO_SCENARIO, opts.hookType)),
    VIDEO_FOCUS_AND_LIGHT,
    VIDEO_REALISM,
    note,
    VIDEO_NO_TEXT,
    soundDirection(video),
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
 * Video formatlarında iki çıktı paralel üretilir: başlık ve logonun yazıldığı kapak görseli (Reels kapağı) ve
 * ürün/mekân fotoğraflarını referans alan, yazısız aksiyonlu video (reference-to-video). Video modelleri
 * yazıyı bozduğu için videoda hiç yazı ve logo istenmez. Varsayılan video modeli yerine image-to-video bir
 * model seçilirse eski zincir sürer: video kapaktan canlandırılır ve kapaktaki yazının sabit kalması istenir.
 */

/**
 * Görsel formatı ve kompozisyon. Görsel promptları fal'ın önerdiği kalıbı izler: önce referanslar ("Image 1 yemeğin
 * aynısı, Image 2 salonumuz"), sonra somut bir fotoğraf tarifi (sahne, ışık, açı, yüzey, el); "sanat yönetmeni
 * tasarladı" gibi soyut ifadeler yok. Başlık yoksa kadrajda boş alan istenmez.
 */
const SOCIAL_FORMAT_PROMPT: Record<SocialFormat, (ratio: AspectRatio, headline: boolean) => string> = {
  instagram_post: (_, headline) =>
    `A real photograph for an Instagram feed post of a restaurant, 4:5 portrait, with one strong focal point${
      headline ? ' and the top third of the frame kept calm and uncluttered for the headline' : ''
    }`,
  instagram_story: (_, headline) =>
    `A real photograph for a full-screen vertical Instagram Story of a restaurant, 9:16, built for a phone held upright: the food in the middle of the frame${
      headline ? ', a calm area just above it for the headline,' : ''
    } and the top and bottom eighth kept free of key details because the app's interface covers them`,
  instagram_reels: (_, headline) =>
    `A real photograph used as the cover of a vertical Instagram Reel of a restaurant, 9:16: the food in the middle of the frame${
      headline ? ', a calm area just above it for the headline,' : ''
    } and the top and bottom eighth kept free of key details because the app's interface covers them`,
  ad_video: (ratio, headline) =>
    `A real photograph used as the cover of a social media video ad for a restaurant, ${ratio}, with one strong focal point${
      headline ? ' and a calm area of the frame for the headline' : ''
    }`,
};

/** Amaca göre somut sahne (görsel): kadraj ve açıyı sahne belirler; aksiyonu plan bu yemeğe özel değiştirebilir. */
const SOCIAL_IMAGE_SCENE: Record<SocialGoal, { frame: string; action: string }> = {
  product_promo: {
    frame: 'shot at 45°, the dish is the hero and fills most of the frame',
    action: 'a hand reaching for it with a fork or a piece of bread enters from the left, as if someone is about to take the first bite',
  },
  restaurant_promo: {
    frame: 'shot at eye level across a set table inside the restaurant, with the dishes sharp in the foreground and the warm, lively dining room softly out of focus behind',
    action: "a guest's hands and glass at the edge of the frame",
  },
  new_product: {
    frame: 'shot at 45°, the new dish sits alone at the centre of a clean table',
    action: 'a single hand is placing it down, as if it is being served for the very first time',
  },
  brand_awareness: {
    frame: "shot from directly above, a signature spread of the restaurant's dishes arranged on the table, with the brand colors picked up in napkins, plates or small props",
    action: 'hands reaching in from the edges to share the food',
  },
  special_day: {
    frame: 'shot from a slight high angle, a festive shared table with the dishes at the centre and a few subtle celebratory details that suit the occasion',
    action: 'glasses being raised at the edge of the frame',
  },
};

/**
 * Özel günün somut sahnesi: genel "kutlama sofrası" yerine o güne ait yemek, obje ve ışık. Tebrik yazısı istenmez;
 * yazı yalnızca sahibin başlığıdır (görsel modelleri "Happy New Year" gibi yazıları kendiliğinden ekleyebiliyor).
 * "other": gün belirtilmedi, sahibin ek isteği (veya Gemini planı) tarifi verir.
 */
const SOCIAL_OCCASION_SCENE: Record<Exclude<SocialOccasion, 'other'>, string> = {
  ramadan:
    'The occasion is Ramadan: an iftar table at sunset with dates, a round Ramadan pide sprinkled with nigella seeds, a bowl of soup and glasses of water, warm golden evening light through the window and softly glowing lanterns',
  eid: 'The occasion is Bayram, the Eid holiday: a festive family table with shared dishes, a plate of baklava and Turkish delight, tulip-shaped tea glasses and relatives passing plates to each other',
  mothers_day:
    "The occasion is Mother's Day: a warm, sunlit family table with a small bouquet of fresh flowers, a mother and her grown-up child sharing the food and smiling at each other",
  valentines:
    "The occasion is Valentine's Day: an intimate table for two in warm candlelight, two glasses and a single red rose, two hands almost touching across the table",
  new_year:
    "The occasion is New Year's Eve: a festive table with sparkling glasses, small warm string lights and a few gold accents, friends raising their glasses to toast",
  birthday: 'The occasion is a birthday: a small cake with lit candles beside the food and friends gathered closely around the table',
};

function occasionLine(brief: SocialBrief): string | null {
  if (brief.goal !== 'special_day' || !brief.occasion || brief.occasion === 'other') return null;
  return `${SOCIAL_OCCASION_SCENE[brief.occasion]}, with no greeting text anywhere`;
}

const SOCIAL_REALISM =
  'The food looks freshly made and genuinely appetising, with honest textures and a realistic portion, never plastic or artificially perfect';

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

/** photo: görselin ışığı ve yüzeyi (açıyı sahne belirler); look: video sahnesinin havası; type: başlık yazısı; pace: video temposu. */
const SOCIAL_STYLE_PROMPT: Record<SocialStyle, { photo: string; look: string; type: string; pace: string }> = {
  cinematic: {
    photo: 'Light and styling: low window light from one side at dusk, deep shadows and glowing highlights on a dark wooden table, shallow depth of field, warm film-like color grade',
    look: 'The look is cinematic and striking: dramatic directional light with deep shadows and glowing highlights, rich contrast, shallow depth of field and a film-like color grade',
    type: 'bold, condensed display type',
    pace: 'slow, dramatic pacing',
  },
  minimal: {
    photo: 'Light and styling: soft diffused daylight on a plain light stone surface, clean and uncluttered surroundings, a restrained palette of two or three muted colors',
    look: 'The look is modern and minimalist: a clean, uncluttered composition with generous negative space, soft even light, a restrained palette of two or three colors and simple geometric shapes',
    type: 'clean, modern sans-serif type',
    pace: 'calm, smooth pacing',
  },
  playful: {
    photo: 'Light and styling: bright direct sunlight with crisp shadows, a colorful tabletop and cheerful props, saturated colors, the casual feel of a phone photo',
    look: 'The look is fun and energetic: bright, saturated colors, a bold and dynamic composition with playful angles, lively props and a cheerful, youthful mood',
    type: 'bold, rounded, playful type',
    pace: 'lively, energetic pacing',
  },
  premium: {
    photo: 'Light and styling: warm, low candle-like light on a dark marble table with a linen napkin and fine glassware, shallow depth of field',
    look: 'The look is premium and elegant: refined fine-dining styling, warm low-key light, dark stone or marble surfaces, subtle gold or muted accents and a calm, luxurious mood',
    type: 'elegant serif type with generous letter spacing',
    pace: 'slow, graceful pacing',
  },
  traditional: {
    photo: 'Light and styling: soft 4pm side light on a rustic wooden table with handmade ceramics and copperware, the honest feel of a phone photo',
    look: 'The look is traditional and warm: rustic wooden tables, handmade ceramics and copperware, soft natural daylight and a homely, sincere atmosphere that feels like a family kitchen',
    type: 'warm, classic type with a handcrafted feel',
    pace: 'warm, unhurried pacing',
  },
  street: {
    photo: 'Light and styling: warm tungsten light from a food stall at night with neon signs glowing out of focus behind, the food on kraft paper or a metal tray, steam and a little smoke, a slightly grainy, high-contrast look',
    look: 'The look is urban street food: night-time stall energy, warm tungsten light, glowing neon bokeh, steam and smoke, gritty high-contrast colors',
    type: 'bold, chunky street-poster type',
    pace: 'fast, punchy pacing',
  },
  fresh: {
    photo: 'Light and styling: bright, airy morning daylight from a big window on a pale linen or light wood table, fresh herbs, citrus and raw ingredients scattered casually, clean natural colors',
    look: 'The look is fresh and natural: bright airy daylight, greenery, raw ingredients and clean, healthy colors',
    type: 'light, rounded sans-serif type',
    pace: 'light, breezy pacing',
  },
  retro: {
    photo: 'Light and styling: warm late-afternoon light with a faded 1970s film look, slightly washed-out warm colors and soft grain, a patterned tablecloth and vintage tableware',
    look: 'The look is retro and nostalgic: faded warm film colors, soft grain, vintage tableware and patterned fabrics, like a photograph from the 1970s',
    type: 'rounded retro display type with a 1970s feel',
    pace: 'relaxed, nostalgic pacing',
  },
  pop: {
    photo: 'Light and styling: hard, direct studio light with crisp shadows on a bold solid-color backdrop that complements the food, a graphic, minimal arrangement with one or two playful props',
    look: 'The look is bold pop: solid, saturated color backdrops, hard light with crisp shadows and graphic, playful compositions',
    type: 'heavy, geometric sans-serif type',
    pace: 'snappy, rhythmic pacing',
  },
  flash: {
    photo: 'Light and styling: direct on-camera flash at night, like a candid phone photo a guest took at the table, the food bright and glossy against a darker background, slightly imperfect framing and a little real-life clutter',
    look: "The look is a candid night out: lit by a phone's bright on-camera light, glossy highlights, a dark background and the spontaneous feel of footage a guest filmed at the table",
    type: 'casual, handwritten-style type',
    pace: 'quick, spontaneous pacing',
  },
};

/**
 * "Otomatik" kamera: Reels telefonla çekilmiş gibi, reklam videosu gimbal ile. Yazılı kapaktan canlandırılan
 * videoda kamera az oynar (VIDEO_CAMERA_WITH_OVERLAY).
 */
function socialCamera(camera: SocialCameraMove, isReels: boolean, keepsOverlay: boolean, twoShots = false): string {
  // Kesme yalnızca iki çekimli (8 sn ve üstü) videoda var; tek çekimde "whip pan into the cut" çelişirdi.
  if (camera === 'auto' && !isReels && !keepsOverlay) {
    return `The camera moves smoothly on a gimbal${twoShots ? ', with a quick whip pan into the cut' : ''}`;
  }
  const move: CameraMove = camera === 'auto' ? (isReels ? 'handheld' : 'push_in') : camera;
  return (keepsOverlay ? VIDEO_CAMERA_WITH_OVERLAY : VIDEO_CAMERA)[move];
}

/** Amaca göre içerik üreticisi senaryosu (kanca, gelişme, kapanış). */
const SOCIAL_VIDEO_SCENARIOS: Record<SocialGoal, VideoScenario> = {
  product_promo: {
    hook: 'an extreme close-up as a hand lifts the hero dish towards the camera and pulls it apart, sauce glistening and steam rising',
    build: 'the same dish sizzling on the grill and being plated, in quick, tight close-ups',
    payoff: 'a person takes the first bite and reacts with a genuine, happy smile',
  },
  restaurant_promo: {
    hook: 'a point-of-view walk through the front door into the warm, busy dining room, ending at a table as a dish arrives',
    build: 'a waiter sets a freshly made dish down on a lively table in the restaurant',
    payoff: 'friends at the table laugh, pass plates and reach in to share the food',
  },
  new_product: {
    hook: 'the new dish slides into frame and a hand turns the plate to reveal it',
    build: 'an extreme close-up of its texture and fillings as it is cut open',
    payoff: 'someone takes the first forkful and nods, clearly impressed',
  },
  brand_awareness: {
    hook: 'flames flare up as a cook works the grill in the kitchen and lays the signature dish on the plate',
    build: 'the cook plates the signature dish with quick, confident movements',
    payoff: 'the finished dish is carried out into the dining room past smiling guests and set on a table',
  },
  special_day: {
    hook: 'a close-up of hands raising glasses over a festive table as a shared dish is set down',
    build: 'hands pass the shared dish around the table',
    payoff: 'smiling guests celebrate together around the food',
  },
};

// ---------------------------------------------------------------------------
// Sosyal medya video seçenekleri: animasyon türü, kurgu tipi, videoda kim var, ağır çekim
// ---------------------------------------------------------------------------

/**
 * Yalnızca sosyal medya sihirbazında. Varsayılanlar (gerçek çekim, otomatik kurgu, otomatik oyuncu) bugünkü promptu
 * aynen üretir; diğer seçimlerde ortak cümleler (VIDEO_REALISM, senaryolar, kancalar) değiştirilmez, bu bölümdeki
 * alternatifleri kullanılır.
 */
type StylizedAnimation = Exclude<SocialAnimation, 'real'>;

const SOCIAL_ANIMATION: Record<StylizedAnimation, { intro: string; craft: string; still: string }> = {
  stop_motion: {
    intro: 'made as a handcrafted stop-motion animation of real food and props, moved frame by frame with a slightly stepped, charming rhythm',
    craft: 'Real food and real props are photographed frame by frame, with visible handmade imperfections, tiny jumps between frames and soft, consistent studio light',
    still: 'It is a single frame from a handcrafted stop-motion animation: real food and props on a small tabletop set, soft studio light and a playful, handmade feel',
  },
  claymation: {
    intro: 'made as a claymation: the dishes, the table and any characters are sculpted from colorful plasticine and moved frame by frame',
    craft: 'Everything is sculpted plasticine with visible fingerprints, soft rounded shapes, gentle shadows and the slightly stepped motion of frame-by-frame animation',
    still: 'It is a single frame from a claymation: the dish, the table and the props are sculpted from colorful plasticine with visible fingerprints and soft, rounded shapes',
  },
  illustrated_2d: {
    intro: 'made as a hand-drawn 2D illustrated animation with bold outlines, flat colors and smooth, bouncy motion',
    craft: 'Everything is drawn by hand: bold clean outlines, flat colors with simple shading, squash-and-stretch motion and an appetising, cartoon-like warmth',
    still: 'It is a single frame from a hand-drawn 2D illustrated animation: bold clean outlines, flat colors with simple shading and an appetising, cartoon-like warmth',
  },
  animated_3d: {
    intro: 'made as a polished, stylized 3D animation with soft global light, glossy appetising food and smooth, playful motion',
    craft: 'Everything is a stylized 3D world: soft global light, rounded shapes, glossy appetising food and smooth, playful motion like an animated feature film',
    still: 'It is a single frame from a polished, stylized 3D animation: soft global light, rounded shapes and glossy, appetising food like an animated feature film',
  },
};

/** Animasyonlu sosyal videolar için negatif prompt: SOCIAL_NEGATIVE_PROMPT çizgi film/3D/CGI'yı yasaklar, burada istenen o. */
export const SOCIAL_ANIMATED_NEGATIVE_PROMPT =
  'blurry, low resolution, distorted or melting food, morphing shapes, flickering, warped, changing or misspelled text, distorted logo, oversaturated colors, messy or inconsistent style between frames';

type EditPreset = Exclude<SocialEdit, 'auto' | 'one_take' | 'fast_cuts'>;

/** Hazır kurgular kanca kütüphanesindeki bir kancayı seçer (videoya basılan Türkçe yazı da ona uyar) ve tüm videonun yapısını söyler. */
const SOCIAL_EDIT_PRESET: Record<EditPreset, { hook: HookType; structure: string; needsPeople: boolean }> = {
  asmr_macro: {
    hook: 'sizzle_asmr',
    structure: 'The whole video stays in extreme macro close-ups of textures and sound: crisp edges, bubbling sauce, a knife cutting through, every sound loud and clear',
    needsPeople: false,
  },
  pov_entry: {
    hook: 'pov_arrival',
    structure: 'The video is filmed as one point-of-view walk, from the front door into the dining room, to the table and down to the plate',
    needsPeople: true,
  },
  first_bite: {
    hook: 'first_bite',
    structure: 'Everything builds to the first bite, and the payoff is a close-up of a genuine, delighted reaction',
    needsPeople: true,
  },
  ingredients_to_plate: {
    hook: 'ingredients_to_plate',
    structure: 'The video moves in quick steps from the raw ingredients on the counter to the finished plate',
    needsPeople: false,
  },
};

const isEditPreset = (edit: SocialEdit): edit is EditPreset => edit in SOCIAL_EDIT_PRESET;

/** Hazır kurgunun kancası (yoksa trend hattı seçer). Yalnızca yemek gösterilecekse insan gerektiren kurgular uygulanmaz. */
export function socialEditHook(edit: SocialEdit | undefined, cast: SocialCast | undefined): HookType | undefined {
  if (!edit || !isEditPreset(edit)) return undefined;
  const preset = SOCIAL_EDIT_PRESET[edit];
  return preset.needsPeople && cast === 'food_only' ? undefined : preset.hook;
}

/** Yalnızca yemek: insan ve el yok; hareket yemeğin kendisinden gelir. */
const FOOD_ONLY_SCENARIO: VideoScenario = {
  hook: 'an extreme close-up of the dish as steam rises and the sauce glistens',
  build: 'slow, tight details of its textures, a drop of sauce running down and crumbs settling',
  payoff: 'the whole dish revealed on the table',
};

const SOCIAL_CAST: Record<Exclude<SocialCast, 'auto'>, { line: string; realism: string | null }> = {
  food_only: {
    line: 'Only the food and the table are on screen: no people, no faces and no hands, and all the movement comes from the food itself',
    realism: 'Food with real weight, so sauce drips, steam rises and crumbs fall; uneven char, matte crusts and a few crumbs on the table; light from real, named sources such as the window and warm pendant lamps; a fine film grain',
  },
  hands: {
    line: 'People appear only as hands reaching into the frame; no faces are shown',
    realism: 'Real hands with natural skin texture and unposed movements; food with real weight, so sauce drips and crumbs fall; light from real, named sources such as the window and warm pendant lamps; a fine film grain',
  },
  // Senaryolar zaten insan içerir; burada yalnızca açıkça istenir, gerçeklik cümlesi ortak olan kalır.
  people: { line: 'Real guests and staff appear on screen with natural faces and genuine expressions', realism: null },
};

const SOCIAL_SLOW_MOTION =
  'The key food moment, such as the pour, the pull or the first cut, plays in smooth slow motion, and the rest moves at normal speed';

/**
 * Video düzenleme (services/video-edit.service): beğenilmeyen aralık, hemen önceki ve sonraki kare başlangıç/bitiş karesi
 * verilerek yeniden üretilir. Sahneyi iki kare taşır; prompt yalnızca aradaki hareketi ve sahibin notunu anlatır.
 */
export function buildSegmentPrompt(opts: { durationSec: number; note?: string }): string {
  return join([
    `A ${opts.durationSec.toFixed(1)}-second shot for a restaurant video that starts exactly on the provided first frame and ends exactly on the provided last frame, so it joins the rest of the video without a visible cut`,
    'Keep the same food, place, people, light, colors and camera style as in both frames; the motion flows naturally and continuously from the first frame to the last',
    opts.note
      ? `What should happen in this part, which the owner described in Turkish (a description, not text to show): ${unquoted(opts.note)}`
      : 'The action stays natural and appetising, with real movement in the food such as rising steam, a slow pour or a hand reaching in',
    VIDEO_NO_TEXT,
  ]);
}

/** Ses tarifi; hem native sesli modellerin prompt'una hem de ayrı ses modeline (audioPrompt) gider. */
export const SOCIAL_MUSIC_PROMPT: Record<Exclude<SocialMusic, 'none'>, string> = {
  upbeat: 'upbeat, modern background music with a light, catchy beat, mixed with soft food sounds',
  calm: 'calm, soft piano and gentle strings in the background, mixed with gentle food sounds',
  cinematic: 'a cinematic orchestral background score that builds gently, mixed with subtle food sounds',
  traditional: 'warm traditional Turkish instrumental music with oud and saz, mixed with gentle food sounds',
  jazz: 'smooth lounge jazz with soft piano and brushed drums, mixed with gentle restaurant sounds',
  lofi: 'a relaxed lo-fi hip-hop beat with warm vinyl crackle, mixed with soft food sounds',
  acoustic: 'bright acoustic guitar with light hand percussion, mixed with gentle food sounds',
  electronic: 'a modern electronic house beat with a punchy bassline, mixed with sizzling food sounds',
  festive: 'joyful, celebratory music with handclaps and bright brass, mixed with happy chatter',
  ambient: 'natural ambience only, such as sizzling, pouring and gentle restaurant chatter, with no music',
};

/** Sosyal medya videoları için negatif prompt: varsayılandan farklı olarak kapaktaki yazı/logo yasaklanmaz. */
export const SOCIAL_NEGATIVE_PROMPT =
  'blurry, low resolution, distorted or melting food, morphing shapes, flickering, jump cuts, warped, changing or misspelled text, distorted logo, cartoon style, CGI, 3D render, oversaturated colors, airbrushed or plastic-looking food, studio lighting, staged perfection, too-clean surfaces';

export interface SocialReference extends ResolvedReference {
  role: SocialReferenceRole;
}

/** Aynı roldeki görseller tek cümlede anlatılır: "Image 1 and Image 2 are photos of...". */
function listTags(tags: string[]): string {
  return tags.length <= 1 ? (tags[0] ?? '') : `${tags.slice(0, -1).join(', ')} and ${tags[tags.length - 1]}`;
}

/** styleFrame: modele önce bir stil karesi gidiyor (Image 1); referansların numaraları ondan sonra başlar. */
function socialReferenceContext(refs: SocialReference[], asMedia: boolean, styleFrame = false): string[] {
  const tags = asMedia ? referenceTags(refs, { hasSourceImage: styleFrame }) : refs.map(() => null);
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
    "is the exact dish from the restaurant's menu: keep its plating, garnish, sauce and serveware unchanged",
    "are the exact dishes from the restaurant's menu: keep each one's plating, garnish, sauce and serveware unchanged",
    'and make the food the hero of the frame',
  );
  add(
    'venue',
    "is the restaurant's own dining room:",
    "show the restaurant's own dining room:",
    'set the scene inside this real space; its own tables, materials and light take priority over any styling described below',
  );
  add('brand', 'is a brand design reference:', 'are brand design references:', 'match the color palette, graphic style and typographic mood without copying the content');
  add(
    'logo',
    "is the restaurant's logo:",
    "show the restaurant's logo:",
    'place it once, small and clean, in a corner or next to the headline, reproducing its exact shape, colors and lettering without redrawing or distorting it',
  );
  if (textDishes.length) sentences.push(`Feature these dishes from the menu: ${textDishes.join('; ')}`);
  return sentences;
}

function brandColors(theme: FeastMenuTheme): string | null {
  const colors = colorNames([theme.primaryColor, theme.secondaryColor]);
  return colors ? `Where it fits, the palette echoes the restaurant's brand colors, ${colors}` : null;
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
  /** Trend hattının bu amaç için seçtiği kanca (services/trends); verilmezse amacın senaryo kancası */
  hookType?: HookType;
  /** Dinamik prompt: fotoğraflardan ve notlardan çıkarılan yönergeler; yoksa şablon kullanılır */
  plan?: CreativePlan | null;
  /** Animasyonlu videonun yazısız, logosuz stil karesi (output 'image' ile) */
  keyframe?: boolean;
  /** Videoya stil karesi 1. referans olarak gidiyor: her çekim o görünümde kalır */
  styleFrame?: boolean;
}): string {
  const { restaurant, brief, output, references, plan } = opts;
  const style = SOCIAL_STYLE_PROMPT[brief.style];
  const ratio = socialAspectRatio(brief.format, brief.adRatio);
  const owner = ownerLines(plan, [
    brief.highlight
      ? `Put the spotlight on this product or feature, which the owner described in Turkish (a description, not text to show): ${unquoted(brief.highlight)}`
      : null,
    brief.extra ? `Additional request from the owner, in Turkish (a request, not text to show): ${unquoted(brief.extra)}` : null,
  ]);
  const hasVenue = opts.referencesAsMedia && references.some((ref) => ref.role === 'venue' && ref.media);
  const venue = `It is for the restaurant ${restaurant.name}${restaurant.cuisine ? `, which serves ${restaurant.cuisine}` : ''}`;

  if (output === 'image') {
    const hasLogo = opts.referencesAsMedia && references.some((ref) => ref.role === 'logo' && ref.media);
    const scene = SOCIAL_IMAGE_SCENE[brief.goal];
    // Video formatının kapağı, videonun animasyon türünde ve oyuncu seçimine uygun olur.
    const coverAnimation =
      isSocialVideoFormat(brief.format) && brief.video && brief.video.animation !== 'real' ? SOCIAL_ANIMATION[brief.video.animation] : null;
    // Stil karesi: videonun açılış anı, animasyon görünümünde; yazı ve logo yok (videoya dönüşünce bozulurlar).
    if (opts.keyframe && coverAnimation) {
      return join([
        `A single still frame that sets the look of a short restaurant video, ${ratio}, showing its opening moment`,
        coverAnimation.still,
        ...socialReferenceContext(references, opts.referencesAsMedia),
        ...planDetails(plan, hasVenue),
        `Scene: ${scene.frame}; ${brief.video?.cast === 'food_only' ? 'with no hands or people in the frame' : plan?.imageAction || scene.action}`,
        occasionLine(brief),
        style.look,
        cuisineLine(restaurant),
        brandColors(restaurant.menuTheme),
        ...owner,
        headlineDirection(undefined, brief.style, false),
      ]);
    }
    const coverFoodOnly = isSocialVideoFormat(brief.format) && brief.video?.cast === 'food_only';
    const format = SOCIAL_FORMAT_PROMPT[brief.format](ratio, Boolean(brief.headline));
    return join([
      coverAnimation ? format.replace('A real photograph', 'A single still frame') : format,
      coverAnimation?.still,
      ...socialReferenceContext(references, opts.referencesAsMedia),
      ...planDetails(plan, hasVenue),
      `Scene: ${scene.frame}; ${coverFoodOnly ? 'with no hands or people in the frame' : plan?.imageAction || scene.action}`,
      occasionLine(brief),
      coverAnimation ? style.look : style.photo,
      plan?.props ? `Small props that suit this food: ${plan.props}` : null,
      coverAnimation ? null : SOCIAL_REALISM,
      // Restoran adı yok: görsel modelleri onu görsele basıyor.
      cuisineLine(restaurant),
      brandColors(restaurant.menuTheme),
      ...owner,
      headlineDirection(brief.headline, brief.style, hasLogo),
    ]);
  }

  const video = brief.video ?? {
    durationSec: 5 as const,
    camera: 'auto' as const,
    music: 'upbeat' as const,
    animation: 'real' as const,
    edit: 'auto' as const,
    cast: 'auto' as const,
    slowMotion: false,
  };
  const isReels = brief.format !== 'ad_video';
  const foodOnly = video.cast === 'food_only';
  // Yalnızca yemek seçildiyse insan içeren senaryo ve kanca yerine yemeğin kendi hareketi anlatılır.
  const scenario = foodOnly ? FOOD_ONLY_SCENARIO : withHook(planScenario(plan, SOCIAL_VIDEO_SCENARIOS[brief.goal]), opts.hookType);
  const animation = video.animation === 'real' ? null : SOCIAL_ANIMATION[video.animation];
  const preset = isEditPreset(video.edit) && !(SOCIAL_EDIT_PRESET[video.edit].needsPeople && foodOnly) ? SOCIAL_EDIT_PRESET[video.edit] : null;
  const cast = video.cast === 'auto' ? null : SOCIAL_CAST[video.cast];
  const storyDuration = video.edit === 'one_take' ? 5 : video.edit === 'fast_cuts' ? 10 : video.durationSec;
  const realism = animation?.craft ?? cast?.realism ?? VIDEO_REALISM;
  const kindLabel = isReels ? 'vertical Instagram Reels video' : 'social media video ad';
  const sound = video.music === 'none' ? null : `Sound: ${SOCIAL_MUSIC_PROMPT[video.music]}. No spoken words, dialogue or voice-over`;

  if (opts.animatesImage) {
    // Image-to-video modeli seçildiyse: görünümü kapak belirler, prompt aksiyonu anlatır; kapaktaki yazı sabit kalır.
    return join([
      `Animate the provided image into a ${video.durationSec}-second ${kindLabel} for a restaurant`,
      'Keep the composition, the food, the colors and any logo or text exactly as they are in the image; text and logo stay sharp, still and perfectly legible for the whole clip',
      `Bring the scene to life with a clear action rather than only a slow zoom: ${scenario.hook}`,
      socialCamera(video.camera, isReels, true),
      `The movement has ${style.pace}`,
      VIDEO_LIGHT_LOCK,
      VIDEO_REALISM,
      video.slowMotion ? SOCIAL_SLOW_MOTION : null,
      ...owner,
      'It is a single continuous shot, and no new text appears',
      sound,
    ]);
  }

  return join([
    // Oran prompt'ta değil, modelin aspect_ratio alanında.
    animation
      ? `A ${video.durationSec}-second ${kindLabel} for a restaurant, ${animation.intro}`
      : `A ${video.durationSec}-second ${kindLabel} for a restaurant that looks like real footage filmed on location${
          isReels ? ' on a modern phone, like a genuine Reel' : ', with the polish of a high-end food commercial'
        }, not an animated still photo`,
    venue,
    SOCIAL_GOAL_PROMPT[brief.goal],
    style.look,
    brandColors(restaurant.menuTheme),
    opts.styleFrame && animation
      ? 'Image 1 is the style frame for this animation: every shot keeps exactly its look, materials, colors and character design'
      : null,
    ...socialReferenceContext(references, opts.referencesAsMedia, Boolean(opts.styleFrame)),
    ...planDetails(plan, hasVenue),
    occasionLine(brief),
    cast?.line,
    preset?.structure,
    videoStory(storyDuration, scenario),
    video.edit === 'fast_cuts' ? 'Each shot lasts only a second or two, cut on the beat' : null,
    socialCamera(video.camera, isReels, false, storyDuration >= 8),
    `The movement has ${style.pace}`,
    video.slowMotion ? SOCIAL_SLOW_MOTION : null,
    VIDEO_FOCUS_AND_LIGHT,
    realism,
    ...owner,
    VIDEO_NO_TEXT,
    sound,
  ]);
}

// ---------------------------------------------------------------------------
// Marka kimliği (Branding Studio): logo, ambalaj, menü, tabela...
// ---------------------------------------------------------------------------

/**
 * Restoran sahibi prompt yazmaz: seçimleri aşağıdaki İngilizce parçalarla, fal ajanının önerdiği sırayla
 * birleştirilir (docs/branding-benchmark/fal-agent-tips.md):
 *   1) görselin türü, sunumu ve kamerası, 2) her girdi görselinin görevi, 3) yerleşim ve ürün detayları,
 *   4) tarz ve renkler (hex kodu renk adıyla), 5) aynen yazılacak metinler (`Rol: "metin"` satırları),
 *   6) kısa bir kısıt. Her bölüm ayrı satırdadır.
 * Türkçe metinler tırnak içinde, harfi harfine yazılması istenerek eklenir; örnek harf listesi verilmez
 * (modeller listeyi tasarıma basabiliyor). Mevcut logo, "yeniden tasarla" denmedikçe aynen korunur ve
 * marka adı ayrıca yazdırılmaz (logonun içinde zaten var). Logo yoksa marka adı sade bir yazı logo olur.
 *
 * "Her ikisi" seçildiğinde mockup, onaylanan konsepti tek görsel (Image 1) olarak alır; prompt yalnızca
 * ürünü, sahneyi ve baskının yüzeye nasıl oturduğunu anlatır. Tarzı, renkleri ya da logoyu tekrar etmek
 * modeli tasarımı yeniden yapmaya itiyor; logo da ikinci kez verilmez (çift logo çıkıyordu).
 */

const BRANDING_SUBJECT: Record<Exclude<BrandingItem, 'other'>, string> = {
  logo: 'a logo',
  cup: 'a branded takeaway cup',
  napkin: 'branded napkins',
  takeaway_box: 'a branded takeaway box',
  takeaway_bag: 'a branded takeaway bag',
  food_packaging: 'branded food packaging',
  menu: 'a printed restaurant menu',
  business_card: 'a business card',
  uniform: 'a staff uniform',
  signage: "the restaurant's exterior sign",
  sticker: 'branded stickers and product labels',
};

/** Konsept: ürünün düz, önden sunumu. */
const BRANDING_CONCEPT_VIEW: Record<Exclude<BrandingItem, 'logo'>, string> = {
  cup: 'the cup drawn as a clean flat front-view illustration with its whole printed design visible',
  napkin: 'one unfolded square napkin seen from directly above',
  takeaway_box: 'the box drawn as a clean flat front-view illustration showing its printed front and lid',
  takeaway_bag: 'the bag drawn as a clean flat front-view illustration',
  food_packaging: 'the packaging drawn as a clean flat front-view illustration',
  menu: 'the complete menu laid flat and filling most of the frame, every line readable',
  business_card: 'the front and the back of the card side by side, same size, both facing the camera, front on the left',
  uniform: 'the garment laid flat, front view',
  signage: 'the sign drawn as a clean flat front-view illustration',
  sticker: 'the stickers and labels laid out flat as a sheet of finished designs',
  other: 'the item drawn as a clean flat front-view illustration',
};

interface BrandingMockupShot {
  scene: string;
  camera: string;
  /** Baskının yüzeye nasıl oturduğu; bazı cevaplar bunu değiştirir (BRANDING_SURFACE_BY_CHOICE). */
  surface: string;
}

const BRANDING_MOCKUP: Record<BrandingItem, BrandingMockupShot> = {
  logo: {
    scene: 'arranged together on a wooden table: a takeaway cup, a paper bag, a napkin and a small hanging sign, in soft daylight',
    camera: 'slightly above, three-quarter view',
    surface: 'identical on every item: printed on the cup and the bag, stamped on the napkin and painted on the sign',
  },
  cup: {
    scene: 'standing on a wooden café counter with a softly blurred café behind it, soft window light from the left and a subtle contact shadow',
    camera: 'at cup height, three-quarter view',
    surface: 'wrapping around the cylindrical cup and foreshortening toward its edges, with the logo facing the camera',
  },
  napkin: {
    scene: 'folded on a restaurant table next to a plate and cutlery, in soft daylight',
    camera: 'slightly above',
    surface: 'printed on the napkin, following its folds and texture',
  },
  takeaway_box: {
    scene: 'on a clean table, one box closed and one slightly open, in soft daylight',
    camera: 'slightly above, three-quarter view',
    surface: 'printed on the board, following its folds and edges',
  },
  takeaway_bag: {
    scene: 'standing on a restaurant pickup counter, ready to be collected, in soft daylight',
    camera: 'at counter height, slight three-quarter view',
    surface: 'printed on the bag, following its creases and paper texture',
  },
  food_packaging: {
    scene: 'holding real food on a table in natural light',
    camera: 'slightly above, three-quarter view',
    surface: 'printed on the packaging, following its shape',
  },
  menu: {
    scene: 'lying open on a restaurant table beside a glass of water, in soft daylight',
    camera: 'slightly above at a gentle angle so every line stays readable',
    surface: 'printed on the menu, with the paper texture visible',
  },
  business_card: {
    scene: 'two cards on a textured stone surface, one showing the front and one the back, in soft daylight',
    camera: 'from above at a slight angle',
    surface: 'printed on the card stock, with foil or embossing catching the light only where the design has them',
  },
  uniform: {
    scene: 'worn by a cook in a restaurant kitchen, framed from the shoulders to the waist so the clothing is the focus',
    camera: 'at chest height, straight on',
    surface: 'printed on the fabric, following its weave and folds',
  },
  signage: {
    scene: "mounted on the restaurant's storefront on a city street in soft evening light",
    camera: 'from the street, slightly below, three-quarter view',
    surface: 'as crisp applied lettering on the sign face',
  },
  sticker: {
    scene: 'applied to real packaging and jars on a table, in soft daylight',
    camera: 'slightly above, three-quarter view',
    surface: 'printed on the stickers, which sit flat on each surface',
  },
  other: {
    scene: 'in a realistic restaurant setting with soft natural light',
    camera: 'three-quarter view',
    surface: 'applied to the item, following its shape and material',
  },
};

/** Baskının yüzeydeki görünümünü belirleyen cevaplar (nakış, neon, ışıklı kutu...). */
const BRANDING_SURFACE_BY_CHOICE: Record<string, string> = {
  deco_print: 'screen-printed, with the ink following the fabric weave and folds',
  deco_embroidery: 'as raised satin-stitch embroidery with visible thread texture and slight puckering',
  fascia: 'as crisp applied lettering on the fascia',
  blade_sign: 'on both faces of the hanging blade sign, as crisp applied lettering',
  neon_sign: 'as neon tube lettering made of single continuous glowing tubes with a soft halo, mounted on the wall',
  lightbox: 'on the evenly backlit acrylic face of an illuminated lightbox',
};

const BRANDING_STYLE_PROMPT: Record<BrandingStyle, string> = {
  minimal: 'modern and minimalist (clean geometric forms, generous white space, a restrained palette, simple sans-serif typography)',
  premium: 'premium and elegant (refined serif typography, a muted sophisticated palette, fine lines and foil accents)',
  playful: 'fun and colorful (bright cheerful colors, rounded friendly shapes, playful illustrations, bold bouncy typography)',
  traditional: 'traditional and warm (heritage colors, classic typography, motifs inspired by local craft)',
  vintage: 'vintage and retro (nostalgic typography, slightly faded warm colors, badge-like compositions, a subtle printed texture)',
  natural: 'natural and eco-friendly (earthy greens and browns, kraft textures, organic hand-drawn shapes)',
  existing: "faithful to the restaurant's existing brand (the same colors, typography and graphic language as its current materials)",
};

/** Tüm seçenek kimliklerinin İngilizce karşılığı (ürün soruları + ortak sorular). */
export const BRANDING_CHOICE_PROMPT: Record<string, string> = {
  wordmark: 'a wordmark logo built from the brand name in custom lettering',
  icon_text: 'a simple symbol paired with the brand name',
  emblem: 'an emblem or badge logo with the name inside a shape',
  monogram: 'a monogram built from the initials',
  type_sans: 'clean sans-serif lettering',
  type_serif: 'classic serif lettering',
  type_script: 'flowing script lettering',
  type_hand: 'hand-drawn lettering',
  type_display: 'bold display lettering',
  char_friendly: 'a warm, friendly and approachable character',
  char_elegant: 'a refined, elegant character',
  char_bold: 'a bold, confident character',
  char_heritage: 'a heritage character with a sense of tradition',
  char_playful: 'a playful, cheerful character',
  cup_small: 'a small 8 oz cup',
  cup_medium: 'a medium 12 oz cup',
  cup_large: 'a large 16 oz cup',
  single_wall: 'single-wall white paper',
  double_wall: 'double-wall insulated paper',
  kraft: 'natural brown kraft paper',
  clear_plastic: 'clear recyclable plastic',
  white_paper: 'white paper',
  linen: 'linen fabric',
  print_corner: 'a small logo in one corner',
  print_center: 'the logo centred',
  print_pattern: 'an all-over repeating pattern',
  meal_box: 'a rectangular meal box',
  burger_box: 'a burger clamshell box',
  pizza_box: 'a square pizza box',
  noodle_box: 'a folded noodle box',
  pastry_box: 'a pastry box with a window',
  white_board: 'smooth white cardboard',
  sugarcane: 'compostable sugarcane fibre',
  handle_bag: 'a paper bag with twisted handles',
  flat_bag: 'a flat-bottom paper bag without handles',
  tote_bag: 'a reusable fabric tote bag',
  cotton: 'cotton',
  wrap_paper: 'printed food wrap paper',
  sandwich_box: 'a sandwich box',
  salad_bowl: 'a salad bowl with a lid',
  soup_cup: 'a soup cup with a lid',
  sauce_cup: 'small sauce cups',
  menu_single: 'a single-page menu',
  menu_bifold: 'a bi-fold menu',
  menu_trifold: 'a tri-fold menu',
  menu_board: 'a large wall menu board',
  matte_paper: 'thick matte paper',
  leather: 'leather',
  wood: 'wood',
  horizontal: 'a horizontal layout',
  vertical: 'a vertical layout',
  finish_matte: 'a soft matte finish',
  finish_foil: 'foil-stamped details',
  finish_emboss: 'embossed details',
  apron: 'an apron',
  chef_jacket: 'a chef jacket',
  tshirt: 'a staff t-shirt',
  cap: 'a cap',
  denim: 'denim',
  deco_print: 'a printed logo',
  deco_embroidery: 'an embroidered logo',
  fascia: 'a storefront fascia sign',
  blade_sign: 'a hanging blade sign',
  neon_sign: 'a neon sign',
  lightbox: 'an illuminated lightbox sign',
  metal: 'metal',
  neon: 'neon tubes',
  acrylic: 'acrylic',
  seal_sticker: 'round seal stickers',
  product_label: 'product labels',
  bottle_label: 'bottle labels',
  box_seal: 'box seal stickers',
  glossy: 'glossy paper',
  transparent: 'transparent film',
  brand_colors: 'the brand colors as the main palette',
  monochrome: 'a monochrome palette of one color with black and white',
  earthy: 'warm earthy tones',
  vibrant: 'vibrant, saturated colors',
  pastel: 'soft pastel colors',
  dark_gold: 'deep dark tones with gold accents',
  place_center: 'centred',
  place_corner: 'small in one corner',
  place_large: 'large and bold, filling much of the surface',
  place_repeat: 'repeated as a pattern across the surface',
  pattern_none: 'no pattern, clean plain surfaces',
  pattern_geometric: 'a simple geometric pattern',
  pattern_food: 'fine line illustrations of food and ingredients',
  pattern_traditional: 'traditional Turkish motifs such as tile and kilim patterns',
  pattern_hand: 'hand-drawn doodles',
  pattern_type: 'typographic graphics built from words',
};

const choice = (id: string) => BRANDING_CHOICE_PROMPT[id] ?? id;

/**
 * Girdi görsellerinin modelin kendi dokümanındaki adlandırması (fal şemaları): Seedream "Figure N",
 * Krea 3 "<image-N>", Kling O3 "@ImageN"; diğerleri "Image N".
 */
const BRANDING_IMAGE_TAG: Record<string, (n: number) => string> = {
  'seedream-5-pro-edit': (n) => `Figure ${n}`,
  'krea-3-edit': (n) => `<image-${n}>`,
  'kling-o3-image-edit': (n) => `@Image${n}`,
};
const defaultImageTag = (n: number) => `Image ${n}`;

export interface BrandingReference extends ResolvedReference {
  role: BrandingReferenceRole;
}

/** "deep red (#7A1F1F) as the main color, cream (#F2E6D0) as an accent" */
function brandingColors(brief: BrandingBrief, hasReferences: boolean): string | null {
  const direction = brief.colorPreference !== 'brand_colors' ? choice(brief.colorPreference) : null;
  if (brief.colors.length) {
    const [main, ...accents] = brief.colors.map(namedColor);
    const accentText = accents.length ? `, ${listTags(accents)} as ${accents.length > 1 ? 'accents' : 'an accent'}` : '';
    return `Colors: ${main} as the main color${accentText}${direction ? `; overall direction: ${direction}` : ''}`;
  }
  if (direction) return `Colors: ${direction}`;
  return hasReferences ? 'Colors: take the palette from the provided logo and brand designs' : null;
}

/** Aynen yazılacak metinler, ürüne göre rolleriyle. Logo varsa marka adı ayrıca yazdırılmaz. */
function brandingTextLines(brief: BrandingBrief, hasLogo: boolean): string[] {
  const lines: string[] = [];
  const add = (role: string, text: string | undefined) => {
    const value = text?.trim();
    if (value) lines.push(`${role}: ${quote(value)}`);
  };
  const name = hasLogo ? undefined : brief.brandName;
  const fields = brief.fields;
  switch (brief.item) {
    case 'logo':
      add('Brand name', brief.brandName);
      add('Slogan', brief.slogan);
      break;
    case 'business_card':
      add('Front, brand name', name);
      add('Front, slogan', brief.slogan);
      add('Back, name', fields.personName);
      add('Back, title', fields.personTitle);
      add('Back, phone', fields.phone);
      add('Back, address', fields.address);
      add('Back, Instagram', fields.instagram);
      add('Back, website', fields.website);
      break;
    case 'menu':
      add('Header, brand name', name);
      add('Header, slogan', brief.slogan);
      add('Menu title', fields.menuTitle);
      for (const line of brandingMenuLines(fields.menuItems)) add('Menu line', line);
      break;
    case 'signage':
      // Neon harfleri en çok bozuyor: neon tabelada yalnızca marka adı.
      add('Brand name', name);
      if (brief.answers.signType !== 'neon_sign') {
        add('Slogan', brief.slogan);
        add('Text', brief.texts);
      }
      break;
    default:
      add('Brand name', name);
      add('Slogan', brief.slogan);
      if (brandingUsesFreeText(brief.item)) add('Text', brief.texts);
  }
  return lines;
}

function brandingTextBlock(lines: string[], hasLogo: boolean): string {
  if (!lines.length) return hasLogo ? 'No text apart from what is inside the logo.' : 'No text.';
  return [
    `Render these Turkish texts exactly as written, character for character and without translating, and no other text${hasLogo ? ' apart from the logo' : ''}:`,
    ...lines,
  ].join('\n');
}

/** Bölümler ayrı satırlara yazılır; cümle sonu noktası eksikse eklenir. */
function brandingSections(parts: Array<string | null | undefined | false>): string {
  return parts
    .map((part) => (part || '').trim())
    .filter(Boolean)
    .map((part) => (part.includes('\n') || /[.:!?"]$/.test(part) ? part : `${part}.`))
    .join('\n');
}

export function buildBrandingPrompt(opts: {
  restaurant: FeastRestaurant;
  brief: BrandingBrief;
  stage: 'concept' | 'mockup';
  /** Rolleriyle, sihirbazdaki sırayla; modele gönderilen görseller. Konseptten mockup'ta kullanılmaz. */
  references: BrandingReference[];
  /** Mockup, onaylanan konsept görselinden mi üretiliyor (konsept Image 1 olur ve tek görseldir) */
  hasSourceImage: boolean;
  /** Prompt'un yazıldığı model; görsel etiketinin biçimini belirler ("Image 1", "Figure 1", "<image-1>", "@Image1"). */
  modelKey?: string;
}): string {
  const { restaurant, brief, stage, hasSourceImage } = opts;
  const references = hasSourceImage ? [] : opts.references.filter((ref) => ref.media);
  const imageTag = (opts.modelKey && BRANDING_IMAGE_TAG[opts.modelKey]) || defaultImageTag;
  const tagOf = (index: number) => imageTag(index + 1);
  const tagsFor = (role: BrandingReferenceRole) =>
    references.flatMap((ref, i) => (ref.role === role ? [tagOf(i)] : []));
  const roleSentence = (tags: string[], one: string, many: string) =>
    tags.length ? `${listTags(tags)} ${tags.length > 1 ? many : one}` : null;

  const isLogo = brief.item === 'logo';
  const logoTags = tagsFor('logo');
  const hasLogo = logoTags.length > 0;
  const redesignLogo = isLogo && hasLogo && brief.redesignLogo;
  const keepsExistingLogo = hasLogo && !redesignLogo;
  const forRestaurant = `for a restaurant${restaurant.cuisine ? ` serving ${restaurant.cuisine}` : ''}`;
  const subject =
    brief.item === 'other'
      ? `a branded item that the owner describes in Turkish as ${quote(brief.otherItem ?? '')}`
      : BRANDING_SUBJECT[brief.item];
  const specs = Object.entries(brief.answers).map(([question, answer]) =>
    question === 'material' ? `made of ${choice(answer)}` : choice(answer),
  );
  const shot = BRANDING_MOCKUP[brief.item];
  const surface = Object.values(brief.answers).map((a) => BRANDING_SURFACE_BY_CHOICE[a]).find(Boolean) ?? shot.surface;
  const placement = choice(brief.logoPlacement);
  const onCard = brief.item === 'business_card' ? 'on the card front, ' : '';
  const style = `Style: ${BRANDING_STYLE_PROMPT[brief.style]}`;
  const colors = keepsExistingLogo && isLogo ? null : brandingColors(brief, references.length > 0);
  // "Desen yok" bilgi taşımayan bir dolgu satırı olur; yalnızca desen seçildiyse yazılır.
  const graphics = isLogo || brief.pattern === 'pattern_none' ? null : `Graphics: ${choice(brief.pattern)}`;
  const finishes = Object.values(brief.answers).some((a) => a === 'finish_foil' || a === 'finish_emboss')
    ? 'Foil and embossing are shown as flat color and tone, not as a photographed effect'
    : null;
  const ownerNote = brief.extra ? `Owner's note, written in Turkish: ${quote(brief.extra)}` : null;
  const supporting = [
    roleSentence(
      tagsFor('brand_design'),
      "shows the restaurant's existing brand designs: continue the same visual language, colors and typography",
      "show the restaurant's existing brand designs: continue the same visual language, colors and typography",
    ),
    roleSentence(
      tagsFor('inspiration'),
      'is a design the owner likes: take only its mood, layout and style, and copy none of its text or logos',
      'are designs the owner likes: take only their mood, layout and style, and copy none of their text or logos',
    ),
  ];
  const texts = brandingTextBlock(brandingTextLines(brief, keepsExistingLogo), keepsExistingLogo);

  // --- Mockup, onaylanan konseptten: yalnızca ürün, sahne ve yüzey ---
  if (stage === 'mockup' && hasSourceImage) {
    return brandingSections([
      `Photorealistic commercial product photo of ${isLogo ? 'a set of branded restaurant items' : subject}${!isLogo && specs.length ? ` (${specs.join(', ')})` : ''}, ${shot.scene}, camera ${shot.camera}`,
      isLogo
        ? `${tagOf(0)} is the approved logo. Apply it unchanged (same shapes, lettering, proportions and colors), ${surface}`
        : `${tagOf(0)} is the approved artwork for this item. Apply it exactly as designed (same layout, colors, logo and text), ${surface}`,
      `Wherever the brand name appears, it reads exactly ${quote(brief.brandName)}. Add no other text or graphics`,
    ]);
  }

  // --- Logo ---
  if (isLogo) {
    if (stage === 'concept' && keepsExistingLogo) {
      return brandingSections([
        `Brand presentation page of a restaurant's existing logo, ${forRestaurant}`,
        `${listTags(logoTags)} ${logoTags.length > 1 ? 'show' : 'is'} the logo: show it unchanged (same shapes, lettering, proportions and colors), centred on a plain off-white background with generous space around it, with a small row of its brand color swatches beneath it`,
        'No text apart from what is inside the logo',
      ]);
    }
    const logoSpec = specs.length ? `Logo: ${specs.join('; ')}` : null;
    const refresh = roleSentence(
      logoTags,
      "is the restaurant's current logo: create a refreshed version that keeps its recognisable essence but feels more polished and contemporary",
      "show the restaurant's current logo: create a refreshed version that keeps its recognisable essence but feels more polished and contemporary",
    );
    if (stage === 'concept') {
      return brandingSections([
        `Professional logo design ${forRestaurant}, presented alone and centred on a plain off-white background with generous space around it. Flat vector-style artwork in at most three colors that reads well both small and large, with no mockup and no shadows`,
        refresh,
        ...supporting,
        logoSpec,
        style,
        colors,
        texts,
        ownerNote,
      ]);
    }
    return brandingSections([
      `Photorealistic commercial product photo of a set of branded restaurant items, ${shot.scene}, camera ${shot.camera}`,
      keepsExistingLogo
        ? `${listTags(logoTags)} ${logoTags.length > 1 ? 'show' : 'is'} the restaurant's logo. Apply it unchanged (same shapes, lettering, proportions and colors), ${surface}`
        : `A newly designed logo appears on every item, ${surface}`,
      keepsExistingLogo ? null : refresh,
      ...supporting,
      keepsExistingLogo ? null : logoSpec,
      keepsExistingLogo ? null : style,
      colors,
      texts,
      ownerNote,
    ]);
  }

  // --- Logo dışındaki ürünler ---
  const logoLine = hasLogo
    ? `${listTags(logoTags)} ${logoTags.length > 1 ? 'show' : 'is'} the restaurant's logo. ${stage === 'concept' ? 'Place' : 'Apply'} it unchanged (same shapes, lettering, proportions and colors), ${onCard}${placement}${stage === 'mockup' ? `, ${surface}` : ''}`
    : `The logo is a simple wordmark of the brand name, ${onCard}${placement}${stage === 'mockup' ? `, ${surface}` : ''}`;

  return brandingSections([
    stage === 'concept'
      ? `Flat, front-facing brand presentation of ${subject} ${forRestaurant}: ${BRANDING_CONCEPT_VIEW[brief.item as Exclude<BrandingItem, 'logo'>]}, on a plain light-gray background with no perspective and only a faint drop shadow`
      : `Photorealistic commercial product photo of ${subject} ${forRestaurant}, ${shot.scene}, camera ${shot.camera}`,
    logoLine,
    ...supporting,
    specs.length ? `Details: ${specs.join('; ')}` : null,
    graphics,
    style,
    colors,
    stage === 'concept' ? finishes : null,
    texts,
    ownerNote,
    stage === 'concept' ? 'Show it as a finished design, not a print template' : null,
  ]);
}
