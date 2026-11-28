import type { HookType } from '../../../../shared/hooks';
import type { RawSignal, SignalSource } from './types';

/**
 * Başlangıç kütüphanesi: canlı kaynak bağlanmadan da kanca seçimi boş kalmasın diye, yemek kısa videolarında
 * belgelenmiş biçimlerden derlenen örnek tarifleri. Medya ya da rakip içeriği içermez, yalnızca tarif.
 * Kaynaklar (2026-11-28):
 *  - TikTok yemek reklamı rehberi (kanca ilk 3 sn, kamera arkası, malzemeden tabağa, trend sesler):
 *    https://ads.tiktok.com/business/en/guides/food-advertising-guide
 *  - NPR, zincir restoranlarda viral peynir uzaması (2025-12-17):
 *    https://www.npr.org/2025/12/17/nx-s1-5598332/chain-restaurants-viral-cheese-pull-social-media
 *  - Meta: müzik veya seslendirmeli Reels "up to 13% higher incremental conversions":
 *    https://www.socialmediatoday.com/news/meta-shares-tips-on-reels-hooks-creative-diversification-in-ads-and-threa/808182/
 *  - Konaklama/restoranda kamera arkası içeriğin öne çıkması (TableIn, 2026-02):
 *    https://www.tablein.com/blog/restaurant-social-media-marketing-trends
 */
interface CuratedEntry {
  id: string;
  hookType: HookType;
  format: 'reel' | 'ad_video';
  hookDescription: string;
  whyItWorks: string;
  sound: string;
  tags: string[];
}

const ENTRIES: CuratedEntry[] = [
  {
    id: 'sizzle-grill-macro',
    hookType: 'sizzle_asmr',
    format: 'reel',
    hookDescription: 'Macro shot of meat hitting a hot grill, fat spitting and steam rising, loud sizzle before any music.',
    whyItWorks: 'Sound and motion stop the scroll in the first second; sensory cues drive rewatches.',
    sound: 'Loud sizzle, music enters after one second',
    tags: ['grill', 'asmr', 'macro'],
  },
  {
    id: 'cheese-pull-pide',
    hookType: 'food_pull',
    format: 'reel',
    hookDescription: 'A pide is pulled apart in close-up and the melted cheese stretches between the halves, steaming.',
    whyItWorks: 'The pull is a proven viral driver for chain restaurants and shows the product in the first frame.',
    sound: 'Quiet ambience and a soft tear',
    tags: ['cheese pull', 'pide', 'close-up'],
  },
  {
    id: 'first-bite-wrap',
    hookType: 'first_bite',
    format: 'reel',
    hookDescription: 'The video opens mid-bite on a crispy wrap with a real crunch and an honest reaction.',
    whyItWorks: 'A real reaction is social proof and makes the viewer imagine the taste.',
    sound: 'Crunch, then a short laugh',
    tags: ['first bite', 'reaction', 'street food'],
  },
  {
    id: 'pov-walk-in',
    hookType: 'pov_arrival',
    format: 'reel',
    hookDescription: 'Handheld point-of-view through the restaurant door, street noise fading into the dining room, food arriving.',
    whyItWorks: 'The viewer pictures themselves there, which drives visits and saves.',
    sound: 'Street noise into room ambience and a greeting',
    tags: ['pov', 'venue', 'handheld'],
  },
  {
    id: 'chef-hands-dough',
    hookType: 'chef_hands',
    format: 'reel',
    hookDescription: 'Tight shot of the cook stretching dough and sliding it into a wood oven, flames visible.',
    whyItWorks: 'Behind-the-scenes content reads as authentic and leads hospitality formats.',
    sound: 'Kitchen clatter and fire crackle',
    tags: ['behind the scenes', 'oven', 'hands'],
  },
  {
    id: 'ingredients-to-plate',
    hookType: 'ingredients_to_plate',
    format: 'reel',
    hookDescription: 'Raw ingredients laid out on the counter, then a hard cut to the finished plate in the same spot.',
    whyItWorks: 'Anticipation followed by an instant payoff; listed in TikTok food formats.',
    sound: 'A beat drop on the cut',
    tags: ['before after', 'ingredients'],
  },
  {
    id: 'satisfying-slice-burger',
    hookType: 'satisfying_cut',
    format: 'reel',
    hookDescription: 'A knife slices a stacked burger in half in one stroke, revealing the juicy layers.',
    whyItWorks: 'A satisfying reveal keeps people watching to the end.',
    sound: 'Crisp cutting sound',
    tags: ['cross-section', 'burger'],
  },
  {
    id: 'breakfast-spread-price',
    hookType: 'price_reveal',
    format: 'reel',
    hookDescription: 'A full Turkish breakfast spread lands on the table in one move, price shown as an overlay at one second.',
    whyItWorks: 'Value shock and curiosity; the price lives in the overlay, not the footage.',
    sound: 'Plates clinking, upbeat music',
    tags: ['breakfast', 'spread', 'value'],
  },
  {
    id: 'city-must-try',
    hookType: 'local_must_try',
    format: 'reel',
    hookDescription: 'Hero bite of a döner with the city named in the overlay, voice-over starting immediately.',
    whyItWorks: 'Local search intent; easy to save and share with friends in the same city.',
    sound: 'Voice-over from the first frame',
    tags: ['local', 'doner', 'recommendation'],
  },
  {
    id: 'meze-tasting',
    hookType: 'spread_tasting',
    format: 'reel',
    hookDescription: 'Six meze plates tasted one after another in fifteen seconds, hands reaching in, real eating sounds.',
    whyItWorks: 'Abundance and value; works for groups and delivery.',
    sound: 'Eating sounds over light music',
    tags: ['meze', 'tasting', 'group'],
  },
  {
    id: 'top-three',
    hookType: 'menu_countdown',
    format: 'reel',
    hookDescription: 'Fast cut to the third signature plate with a "top 3" overlay, saving the best dish for last.',
    whyItWorks: 'An open loop keeps viewers watching for number one.',
    sound: 'Trend audio with a beat per plate',
    tags: ['countdown', 'signature dishes'],
  },
];

export const curatedSource: SignalSource = {
  name: 'curated',
  enabled: () => true,
  fetch: async (): Promise<RawSignal[]> =>
    ENTRIES.map((entry) => ({
      source: 'curated',
      externalId: entry.id,
      format: entry.format,
      hookType: entry.hookType,
      hookDescription: entry.hookDescription,
      analysis: { whyItWorks: entry.whyItWorks, sound: entry.sound, pacing: 'cut every 1-3 seconds', tags: entry.tags },
    })),
};
