import { z } from 'zod';
import type { RawSignal, SignalSource } from './types';

/**
 * Meta Ad Library API (Graph API v27.0, `ads_archive`):
 * https://developers.facebook.com/docs/graph-api/reference/ads_archive/
 * https://developers.facebook.com/docs/graph-api/reference/archived-ad/
 *
 * Sınırlar (belgede yazan):
 *  - Ticari reklamlar yalnızca AB'ye ulaştıysa döner: "Ads that did not reach any location in the EU will only return
 *    if they are about" siyaset. Bu yüzden ülkeler varsayılan olarak AB'dir; Almanya, Hollanda ve Avusturya'daki Türk
 *    restoranları Türkçe reklam verdiği için Türkçe arama terimleri de sonuç getirir.
 *  - Harcama ve gösterim yalnızca siyasi reklamlarda var; performans göstergesi yayında kalma süresi ve `eu_total_reach`.
 *  - `ad_snapshot_url` reklamı gösteren bir sayfadır, doğrudan medya dosyası değildir: analiz reklam metniyle yapılır.
 * Erişim: Meta geliştirici uygulaması ve kimlik doğrulaması; belirteç META_AD_LIBRARY_TOKEN.
 */
export const META_GRAPH_VERSION = 'v27.0';
const ENDPOINT = `https://graph.facebook.com/${META_GRAPH_VERSION}/ads_archive`;
const FIELDS = [
  'id',
  'page_name',
  'ad_creative_bodies',
  'ad_snapshot_url',
  'ad_delivery_start_time',
  'ad_delivery_stop_time',
  'eu_total_reach',
  'publisher_platforms',
].join(',');
/** Arama başına en fazla sayfa ve sayfa boyutu: bir yenileme turu sınırlı kalsın. */
const MAX_PAGES = 3;
const PAGE_LIMIT = 50;
const DAY_MS = 86_400_000;

const adSchema = z.object({
  id: z.string(),
  page_name: z.string().optional(),
  ad_creative_bodies: z.array(z.string()).optional(),
  ad_snapshot_url: z.string().optional(),
  ad_delivery_start_time: z.string().optional(),
  ad_delivery_stop_time: z.string().optional(),
  eu_total_reach: z.number().optional(),
  publisher_platforms: z.array(z.string()).optional(),
});
const pageSchema = z.object({
  data: z.array(z.unknown()),
  paging: z.object({ next: z.string().optional() }).optional(),
});

export interface MetaAdLibraryConfig {
  token: string | undefined;
  searchTerms: string[];
  countries: string[];
  fetch?: typeof fetch;
  now?: () => Date;
}

const parseDate = (value: string | undefined) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

export function toRawSignal(ad: z.infer<typeof adSchema>, now: Date): RawSignal {
  const startedAt = parseDate(ad.ad_delivery_start_time);
  const stoppedAt = parseDate(ad.ad_delivery_stop_time);
  // Durma tarihi boşsa reklam hâlâ yayında: bugüne kadar sayılır.
  const end = stoppedAt ?? now;
  const runDays = startedAt ? Math.max(0, Math.floor((end.getTime() - startedAt.getTime()) / DAY_MS)) : undefined;
  return {
    source: 'meta_ad_library',
    externalId: ad.id,
    url: ad.ad_snapshot_url ?? null,
    caption: ad.ad_creative_bodies?.join('\n').slice(0, 4000) ?? null,
    advertiser: ad.page_name ?? null,
    format: ad.publisher_platforms?.includes('INSTAGRAM') ? 'reel' : 'ad_video',
    startedAt,
    lastSeenAt: now,
    metrics: { runDays, reachUpper: ad.eu_total_reach },
  };
}

export function createMetaAdLibrarySource(config: MetaAdLibraryConfig): SignalSource {
  const doFetch = config.fetch ?? fetch;
  const now = config.now ?? (() => new Date());

  async function search(term: string): Promise<RawSignal[]> {
    const params = new URLSearchParams({
      search_terms: term,
      ad_type: 'ALL',
      ad_active_status: 'ALL',
      media_type: 'VIDEO',
      ad_reached_countries: JSON.stringify(config.countries),
      fields: FIELDS,
      limit: String(PAGE_LIMIT),
      access_token: config.token ?? '',
    });
    let url: string | undefined = `${ENDPOINT}?${params.toString()}`;
    const signals: RawSignal[] = [];
    for (let page = 0; url && page < MAX_PAGES; page += 1) {
      const response = await doFetch(url);
      if (!response.ok) {
        // Meta hata gövdesi kullanıcıya gitmez; yalnızca durum kodu loglanır.
        throw new Error(`Meta Ad Library request failed with HTTP ${response.status}`);
      }
      const body = pageSchema.parse(await response.json());
      for (const item of body.data) {
        const ad = adSchema.safeParse(item);
        if (ad.success) signals.push(toRawSignal(ad.data, now()));
      }
      url = body.paging?.next;
    }
    return signals;
  }

  return {
    name: 'meta_ad_library',
    enabled: () => Boolean(config.token),
    async fetch() {
      const results: RawSignal[] = [];
      for (const term of config.searchTerms) results.push(...(await search(term)));
      // Aynı reklam birden çok terimle gelebilir.
      return [...new Map(results.map((signal) => [signal.externalId, signal])).values()];
    },
  };
}
