import type { TKey } from '../i18n';

/** Native sekme çubuğundaki sekmeler; sıra çubuktaki sıradır. */
export const TABS = [
  { id: 'home', path: '/', title: 'nav.home', symbol: 'house', selectedSymbol: 'house.fill' },
  { id: 'studio', path: '/app', title: 'nav.studio', symbol: 'sparkles.rectangle.stack', selectedSymbol: 'sparkles.rectangle.stack.fill' },
] as const satisfies readonly { id: string; path: string; title: TKey; symbol: string; selectedSymbol: string }[];

export type TabId = (typeof TABS)[number]['id'];

export interface RouteChrome {
  tab: TabId;
  /** Üst çubuk başlığı; null ise marka adı ("feast lens") gösterilir. */
  title: TKey | null;
  /** Sekmenin kök ekranı mı? Kökte başlık yazısı yok (sayfanın kendi başlığı var), derinde geri düğmesi gösterilir. */
  isRoot: boolean;
  /** Adım adım sihirbaz mı? iOS'taki tam ekran akışlar gibi sekme çubuğu gizlenir, alt "Devam" çubuğu ona çarpmaz. */
  isFlow: boolean;
}

const FLOW_SEGMENTS = new Set(['wizard', 'campaign-wizard', 'social', 'branding']);

/** Bir yolun hangi sekmeye ait olduğunu ve üst çubukta ne gösterileceğini söyler. Tek kaynak budur. */
export function chromeForPath(pathname: string): RouteChrome {
  const parts = pathname.split('/').filter(Boolean);

  if (parts[0] === 'app' || parts[0] === 'login' || parts[0] === 'register') {
    if (parts[0] === 'login') return { tab: 'studio', title: 'nav.login', isRoot: true, isFlow: false };
    if (parts[0] === 'register') return { tab: 'studio', title: 'nav.register', isRoot: false, isFlow: false };
    if (parts.length === 1) return { tab: 'studio', title: 'nav.projects', isRoot: true, isFlow: false };
    if (parts[2] === 'new') return { tab: 'studio', title: 'nav.newProject', isRoot: false, isFlow: false };
    return { tab: 'studio', title: 'nav.project', isRoot: false, isFlow: FLOW_SEGMENTS.has(parts[3] ?? '') };
  }
  return { tab: 'home', title: null, isRoot: parts.length === 0, isFlow: false };
}
