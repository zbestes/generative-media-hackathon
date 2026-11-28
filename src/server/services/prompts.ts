import type { FeastMenuTheme, FeastRestaurant } from '../../shared/feast';
import type { GenerationRequest } from '../../shared/schemas';
import { getTheme, type ThemeId } from '../../shared/themes';
import type { Campaign, Product, ResolvedReference } from '../db/schema';

/**
 * Prompt mühendisliği tek yerde: normal modda tema + restoran bilgisinden prompt kurulur,
 * gelişmiş modda kullanıcının yazdığı prompt'taki {{değişkenler}} doldurulur.
 */

const PRODUCT_BASE =
  'professional commercial food photography for a restaurant menu, appetizing, highly detailed, sharp focus, true-to-life colors, no text, no watermark';

const CAMPAIGN_IMAGE_BASE =
  'eye-catching promotional social media visual for a restaurant campaign, bold composition with clean negative space for a headline, commercial advertising quality';

const CAMPAIGN_VIDEO_BASE =
  'short cinematic promotional video for a restaurant, smooth slow camera movement, steam and sizzling details, appetizing close-ups, commercial advertising quality';

export const DEFAULT_NEGATIVE_PROMPT =
  'blurry, low quality, deformed, distorted, watermark, logo, garbled text, extra limbs, cartoon, plastic looking food';

function restaurantThemePrompt(theme: FeastMenuTheme): string {
  const parts = [
    theme.style ? `styling: ${theme.style}` : null,
    theme.primaryColor || theme.secondaryColor
      ? `color palette inspired by ${[theme.primaryColor, theme.secondaryColor].filter(Boolean).join(' and ')}`
      : null,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : getTheme('minimal-studio').prompt;
}

export function themePrompt(themeId: ThemeId, restaurant: FeastRestaurant): string {
  return themeId === 'restaurant' ? restaurantThemePrompt(restaurant.menuTheme) : getTheme(themeId).prompt;
}

function fillTemplate(template: string, vars: Record<string, string | null | undefined>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, key: string) => vars[key] ?? '');
}

const join = (parts: Array<string | null | undefined>) =>
  parts
    .map((part) => part?.trim())
    .filter(Boolean)
    .join('. ');

// ---------------------------------------------------------------------------
// Referanslar (panelden sürüklenen öğeler)
// ---------------------------------------------------------------------------

/** Referans medya dosyaları modele gönderildikleri sırayla numaralanır (image 1, image 2...). */
function mediaKind(mimeType: string | null): 'image' | 'video' | 'audio' {
  if (mimeType?.startsWith('video/')) return 'video';
  if (mimeType?.startsWith('audio/')) return 'audio';
  return 'image';
}

function describeReference(ref: ResolvedReference, index: number): string {
  if (!ref.media) {
    // Görseli olmayan ürün: adı ve açıklaması metin olarak kullanılır.
    return ref.description ? `${ref.label} (${ref.description})` : ref.label;
  }
  return `${ref.label} (reference ${mediaKind(ref.mimeType)} ${index})`;
}

/** Gelişmiş moddaki @1, @2... işaretlerini referansın açıklamasıyla değiştirir. */
function applyReferenceTokens(prompt: string, refs: ResolvedReference[]): { text: string; usedTokens: boolean } {
  let usedTokens = false;
  const text = prompt.replace(/@(\d+)/g, (match, num: string) => {
    const ref = refs[Number(num) - 1];
    if (!ref) return match;
    usedTokens = true;
    return describeReference(ref, Number(num));
  });
  return { text, usedTokens };
}

function referenceContext(refs: ResolvedReference[]): string | null {
  if (refs.length === 0) return null;
  return `Use these references: ${refs.map((ref, i) => describeReference(ref, i + 1)).join('; ')}`;
}

function advancedPrompt(
  request: Extract<GenerationRequest, { mode: 'advanced' }>,
  vars: Record<string, string | null | undefined>,
  restaurant: FeastRestaurant,
  refs: ResolvedReference[],
): string {
  const { text, usedTokens } = applyReferenceTokens(fillTemplate(request.prompt, vars), refs);
  return join([
    text,
    usedTokens ? null : referenceContext(refs),
    request.themeId ? themePrompt(request.themeId, restaurant) : null,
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
}): string {
  const { restaurant, product, request, references = [] } = opts;

  if (request.mode === 'advanced') {
    return advancedPrompt(
      request,
      { product: product.name, description: product.description, category: product.category, restaurant: restaurant.name },
      restaurant,
      references,
    );
  }

  return join([
    PRODUCT_BASE,
    `Dish: ${[product.name, product.description].filter(Boolean).join(' — ')}`,
    restaurant.cuisine ? `Cuisine: ${restaurant.cuisine}` : null,
    themePrompt(request.themeId, restaurant),
    referenceContext(references),
    request.note,
  ]);
}

export function buildCampaignPrompt(opts: {
  restaurant: FeastRestaurant;
  campaign: Pick<Campaign, 'title' | 'description'>;
  request: GenerationRequest;
  kind: 'image' | 'video';
  references?: ResolvedReference[];
}): string {
  const { restaurant, campaign, request, kind, references = [] } = opts;

  if (request.mode === 'advanced') {
    return advancedPrompt(
      request,
      { campaign: campaign.title, description: campaign.description, restaurant: restaurant.name },
      restaurant,
      references,
    );
  }

  return join([
    kind === 'image' ? CAMPAIGN_IMAGE_BASE : CAMPAIGN_VIDEO_BASE,
    `Restaurant: ${restaurant.name}${restaurant.cuisine ? ` (${restaurant.cuisine})` : ''}`,
    `Campaign: ${campaign.title}`,
    campaign.description,
    themePrompt(request.themeId, restaurant),
    referenceContext(references),
    request.note,
  ]);
}
