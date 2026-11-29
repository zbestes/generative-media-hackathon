import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BRANDING_ITEMS } from '../../shared/branding';
import type { FeastRestaurant } from '../../shared/feast';
import { HOOK_TYPES } from '../../shared/hooks';
import { brandingBriefSchema, generationRequestSchema, productGenerationRequestSchema, socialBriefSchema } from '../../shared/schemas';
import { SOCIAL_CAMERA_MOVES, SOCIAL_FORMATS, SOCIAL_GOALS, SOCIAL_STYLES, isSocialVideoFormat } from '../../shared/social';
import { THEME_IDS } from '../../shared/themes';
import type { ResolvedReference } from '../db/schema';
import { buildBrandingPrompt, buildCampaignPrompt, buildProductPrompt, buildSocialPrompt } from '../services/prompts';

/**
 * Prompt kalite evali: her ürünün promptu, girdilerin tüm kombinasyonlarında model belgelerinden ve araştırmadan
 * çıkan kurallara uymalı. Canlı çağrı yok; kural ihlali listesi boş olmalı.
 *  - Tırnak yalnızca görsele yazılacak metin içindir (Seedream: "Use double quotation marks for the text that
 *    needs to appear"; OpenAI: "Put required wording in quotes").
 *  - Video: köşeli parantez yok (H3 onları seslendirebilir), oran prompt'ta değil alanda, kanca ilk saniyede
 *    (TikTok: "hook in the first three seconds"), videoda yazı yok, ses en sonda tek "Sound:" cümlesi.
 *  - Seedream promptu 600 İngilizce kelimenin altında (Runware Seedream 5.0 Pro rehberi: "under 600 English words").
 *  - Menü düzenlemesi Image 1'i anar ve kapanış cümlesiyle biter (Seedream: "say the rest stays").
 */
const restaurant: FeastRestaurant = {
  id: 'r', name: 'Köz Ocakbaşı', description: null, cuisine: 'Ocakbaşı', logoUrl: null, coverImageUrl: null, address: null,
  phone: null, openingHours: [], menuTheme: { primaryColor: '#d7263d', secondaryColor: null, fontFamily: null, style: null }, socials: {},
};
const ref = (type: ResolvedReference['type'], label: string, media = true): ResolvedReference => ({
  type, id: label, label, description: null, media: media ? `assets/${label}.jpg` : null, mimeType: media ? 'image/jpeg' : null,
});
const HEADLINE = 'Şimdi açığız: İskender günü!';

type Product = 'menu' | 'campaign_image' | 'campaign_video' | 'social_image' | 'social_video' | 'branding';
interface Case { product: Product; label: string; prompt: string; video: boolean; withAudio: boolean; headline?: string; animatesImage?: boolean }

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 20);

function rules(c: Case): string[] {
  const out: string[] = [];
  const p = c.prompt;
  if (p.includes('—')) out.push('em dash');
  for (const bad of ['{{', '{dish}', 'undefined', 'null', 'NaN', '[object']) if (p.includes(bad)) out.push(`leftover "${bad}"`);
  const dupes = sentences(p).filter((s, i, all) => all.indexOf(s) !== i);
  if (dupes.length) out.push(`repeated sentence: ${dupes[0].slice(0, 60)}`);
  if (c.product !== 'branding') {
    const quotes = (p.match(/"/g) ?? []).length; // çift tırnak sayısı
    const expected = c.headline && !c.video ? 2 : 0;
    if (quotes !== expected) out.push(`${quotes} double quotes, expected ${expected}`);
  }
  if (c.headline && !c.video && !p.includes(`"${c.headline}"`)) out.push('headline not kept verbatim');
  if (c.video) {
    if (/[[\]]/.test(p)) out.push('square brackets in a video prompt');
    if (/\b(9:16|16:9|1:1|4:5|3:4)\b/.test(p)) out.push('aspect ratio inside a video prompt');
    if (!c.animatesImage && !/first (second|two seconds)/.test(p)) out.push('no hook in the first second');
    if (!/No on-screen text|no new text appears/.test(p)) out.push('video may draw text');
    const last = sentences(p).at(-1) ?? '';
    const soundAt = p.indexOf('Sound:');
    if (c.withAudio && soundAt === -1) out.push('sound requested but no Sound: line');
    if (c.withAudio && soundAt !== -1 && !p.slice(soundAt).includes('No spoken words') && !last.includes('no spoken words')) out.push('no speech guard');
    if (!c.withAudio && soundAt !== -1) out.push('Sound: line on a silent video');
  }
  if (c.product === 'menu' || c.product === 'campaign_image') {
    if (words(p) > 600) out.push(`${words(p)} words, Seedream guide says under 600`);
  }
  return out;
}

function* cases(): Generator<Case> {
  const normal = (themeId: (typeof THEME_IDS)[number]) => generationRequestSchema.parse({ mode: 'normal', themeId });
  for (const themeId of THEME_IDS) {
    for (const hasSourceImage of [false, true]) {
      const venue = { ...ref('asset', 'Salon'), menuRole: 'venue' as const };
      const logo = { ...ref('asset', 'Logo'), menuRole: 'logo' as const };
      for (const references of [[], [ref('asset', 'Logo')], [ref('product', 'Künefe', false)], [venue], [logo], [venue, venue, logo]]) {
        yield {
          product: 'menu', label: `menu ${themeId} src=${hasSourceImage} refs=${references.length}`, video: false, withAudio: false,
          prompt: buildProductPrompt({ restaurant, product: { name: 'Adana Kebap', description: 'Acılı zırh kıyması', category: null }, request: productGenerationRequestSchema.parse({ mode: 'normal', themeId }), references, hasSourceImage }),
        };
      }
    }
    for (const references of [[], [ref('product', 'Lahmacun'), ref('product', 'Ayran')]]) {
      yield {
        product: 'campaign_image', label: `campaign image ${themeId} refs=${references.length}`, video: false, withAudio: false,
        prompt: buildCampaignPrompt({ restaurant, campaign: { title: 'Hafta sonu', description: 'İki lahmacun alana ayran' }, request: normal(themeId), kind: 'image', references }),
      };
      for (const durationSec of [5, 10]) {
        for (const withAudio of [false, true]) {
          for (const hookType of [undefined, ...HOOK_TYPES]) {
            for (const hasSourceImage of [false, true]) {
              yield {
                product: 'campaign_video', label: `campaign video ${themeId} ${durationSec}s audio=${withAudio} hook=${hookType} i2v=${hasSourceImage}`,
                video: true, withAudio, animatesImage: hasSourceImage,
                prompt: buildCampaignPrompt({
                  restaurant, campaign: { title: 'Hafta sonu', description: 'İki lahmacun alana ayran' }, request: normal(themeId), kind: 'video', references,
                  acceptsImages: true, hasSourceImage, video: { withAudio, durationSec }, hookType,
                }),
              };
            }
          }
        }
      }
    }
  }
  for (const format of SOCIAL_FORMATS) {
    for (const goal of SOCIAL_GOALS) {
      for (const style of SOCIAL_STYLES) {
        for (const headline of [undefined, HEADLINE]) {
          const brief = socialBriefSchema.parse({ format, goal, style, headline, highlight: 'Közde patlıcan' });
          const references = [{ ...ref('product', 'Karışık Izgara'), role: 'product' as const }, { ...ref('asset', 'logo'), role: 'logo' as const }];
          yield {
            product: 'social_image', label: `social image ${format} ${goal} ${style} headline=${Boolean(headline)}`, video: false, withAudio: false, headline,
            prompt: buildSocialPrompt({ restaurant, brief, output: 'image', references, referencesAsMedia: true, animatesImage: false }),
          };
          if (!isSocialVideoFormat(format)) continue;
          for (const durationSec of [5, 10] as const) {
            for (const music of ['none', 'upbeat', 'traditional'] as const) {
              for (const animatesImage of [false, true]) {
                // Her kamera hareketi denenir (yalnızca "auto" denenirken push_in/orbit... hiç üretilmiyordu).
                for (const camera of SOCIAL_CAMERA_MOVES) {
                const videoBrief = socialBriefSchema.parse({ format, goal, style, headline, video: { durationSec, camera, music } });
                for (const hookType of [undefined, HOOK_TYPES[(goal.length + style.length) % HOOK_TYPES.length]]) {
                  yield {
                    product: 'social_video', label: `social video ${format} ${goal} ${style} ${durationSec}s ${music} ${camera} i2v=${animatesImage} hook=${hookType}`,
                    video: true, withAudio: music !== 'none', headline, animatesImage,
                    prompt: buildSocialPrompt({ restaurant, brief: videoBrief, output: 'video', references: animatesImage ? [] : references.slice(0, 1), referencesAsMedia: !animatesImage, animatesImage, hookType }),
                  };
                }
                }
              }
            }
          }
        }
      }
    }
  }
  for (const item of BRANDING_ITEMS) {
    for (const stage of ['concept', 'mockup'] as const) {
      const brief = brandingBriefSchema.parse({ item, style: 'traditional', brandName: 'Köz Ocakbaşı', otherItem: item === 'other' ? 'menü tahtası' : undefined });
      yield {
        product: 'branding', label: `brand ${item} ${stage}`, video: false, withAudio: false,
        prompt: buildBrandingPrompt({ restaurant, brief, stage, references: [], hasSourceImage: stage === 'mockup' }),
      };
    }
  }
}

test('every product prompt follows the documented prompting rules across all input combinations', () => {
  const failures: string[] = [];
  const counts = new Map<Product, number>();
  for (const c of cases()) {
    counts.set(c.product, (counts.get(c.product) ?? 0) + 1);
    for (const problem of rules(c)) failures.push(`${c.label}: ${problem}`);
  }
  for (const product of ['menu', 'campaign_image', 'campaign_video', 'social_image', 'social_video', 'branding'] as const) {
    assert.ok((counts.get(product) ?? 0) > 0, `${product} covered`);
  }
  // Aynı kuralın aynı üründe tekrarını özetle: hata listesi okunur kalsın.
  const summary = [...new Set(failures.map((f) => f.replace(/^(\S+ \S+).*?: /, '$1: ')))];
  assert.deepEqual(summary, [], `${failures.length} violations`);
});
