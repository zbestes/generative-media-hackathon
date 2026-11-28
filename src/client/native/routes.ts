import type { TKey } from '../i18n';

/** Native sekme çubuğundaki sekmeler; sıra çubuktaki sıradır. */
export const TABS = [
  { id: 'home', path: '/', title: 'nav.home', symbol: 'house', selectedSymbol: 'house.fill' },
  { id: 'listings', path: '/listings', title: 'nav.listings', symbol: 'storefront', selectedSymbol: 'storefront.fill' },
  { id: 'post', path: '/listings/new', title: 'nav.newListing', symbol: 'plus.circle', selectedSymbol: 'plus.circle.fill' },
  { id: 'studio', path: '/app', title: 'nav.studio', symbol: 'sparkles.rectangle.stack', selectedSymbol: 'sparkles.rectangle.stack.fill' },
] as const satisfies readonly { id: string; path: string; title: TKey; symbol: string; selectedSymbol: string }[];

export type TabId = (typeof TABS)[number]['id'];

export interface RouteChrome {
  tab: TabId;
  /** Üst çubuk başlığı; null ise marka adı ("feast lens") gösterilir. */
  title: TKey | null;
  /** Sekmenin kök ekranı mı? Kökte büyük başlık, derinde geri düğmesi gösterilir. */
  isRoot: boolean;
}

/** Bir yolun hangi sekmeye ait olduğunu ve üst çubukta ne gösterileceğini söyler. Tek kaynak budur. */
export function chromeForPath(pathname: string): RouteChrome {
  const parts = pathname.split('/').filter(Boolean);

  if (parts[0] === 'app' || parts[0] === 'login' || parts[0] === 'register') {
    if (parts[0] === 'login') return { tab: 'studio', title: 'nav.login', isRoot: true };
    if (parts[0] === 'register') return { tab: 'studio', title: 'nav.register', isRoot: false };
    if (parts.length === 1) return { tab: 'studio', title: 'nav.projects', isRoot: true };
    if (parts[2] === 'new') return { tab: 'studio', title: 'nav.newProject', isRoot: false };
    return { tab: 'studio', title: 'nav.project', isRoot: false };
  }
  if (parts[0] === 'listings') {
    if (parts.length === 1) return { tab: 'listings', title: 'nav.listings', isRoot: true };
    if (parts[1] === 'new') return { tab: 'post', title: 'nav.newListing', isRoot: true };
    return { tab: 'listings', title: 'nav.listing', isRoot: false };
  }
  return { tab: 'home', title: null, isRoot: parts.length === 0 };
}
