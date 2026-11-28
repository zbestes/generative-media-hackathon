import { App } from '@capacitor/app';
import type { PluginListenerHandle } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Network } from '@capacitor/network';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import {
  NativeNavigation,
  type NativeNavigationBarButton,
  type NativeNavigationNavbarOptions,
  type NativeNavigationTabbarOptions,
} from '@capgo/capacitor-native-navigation';
import { focusManager, onlineManager } from '@tanstack/react-query';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import { useMe } from '../lib/queries';
import { isNativeApp } from './platform';
import { chromeForPath, TABS } from './routes';

// iOS'ta üst ve alt çubuklar gerçek UIKit çubuklarıdır (UINavigationBar, UITabBarController); iOS 26+ onları
// sistemin Liquid Glass malzemesiyle çizer. Yönlendirme React Router'da kalır; bu bileşen yalnızca çubukları
// o anki yola göre ayarlar ve çubuk olaylarını yönlendiriciye çevirir.
// Kaynak: @capgo/capacitor-native-navigation README ("Minimal Usage", "Modals, sheets, and popovers").

const BRAND_TINT = '#ff3131';
const LOGOUT_ID = 'logout';
const LANGUAGE_ID = 'language';

// Son gönderilen seçenekler: bir kaplama (ör. alttan açılan çekmece) çubukları gizleyip geri açarken aynısını
// yeniden göndermek gerekir; `setTabbar({ hidden: false })` sekmeler olmadan çubuğu temizler.
let lastNavbar: NativeNavigationNavbarOptions = { hidden: true };
let lastTabbar: NativeNavigationTabbarOptions = { hidden: true };
let overlayCount = 0;

function applyChrome(): void {
  const hidden = overlayCount > 0;
  void NativeNavigation.setNavbar({ ...lastNavbar, hidden: hidden || lastNavbar.hidden });
  void NativeNavigation.setTabbar({ ...lastTabbar, hidden, animated: true });
}

/** Tam ekran bir web kaplaması açıkken native çubukları gizler (kaplama WebView'ın içinde, çubukların altında kalır). */
export function useNativeOverlay(open: boolean): void {
  useEffect(() => {
    if (!isNativeApp || !open) return;
    overlayCount += 1;
    applyChrome();
    return () => {
      overlayCount = Math.max(0, overlayCount - 1);
      applyChrome();
    };
  }, [open]);
}

interface NativeChromeProps {
  onLogout: () => void;
}

export function NativeChrome({ onLogout }: NativeChromeProps) {
  const { t, lang, setLang } = useI18n();
  const { data: user } = useMe();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  // Olay dinleyicileri bir kez kaydedilir; en güncel değerlere ref üzerinden ulaşırlar.
  const latest = useRef({ navigate, onLogout, lang, setLang, pathname });
  useEffect(() => {
    latest.current = { navigate, onLogout, lang, setLang, pathname };
  });

  // Bir kerelik kurulum: çubuk sunucusu, durum çubuğu, uygulama yaşam döngüsü, ağ durumu, açılış ekranı.
  useEffect(() => {
    void NativeNavigation.configure({ contentInsetMode: 'css', animationDuration: 360 });
    void StatusBar.setStyle({ style: Style.Light });

    // TanStack Query'nin React Native için önerdiği bağlama: odak ve çevrimiçi durumu platformdan gelir.
    // https://tanstack.com/query/latest/docs/framework/react/react-native
    focusManager.setEventListener((setFocused) => {
      const handle = App.addListener('appStateChange', ({ isActive }) => setFocused(isActive));
      return () => void handle.then((h) => h.remove());
    });
    onlineManager.setEventListener((setOnline) => {
      void Network.getStatus().then((status) => setOnline(status.connected));
      const handle = Network.addListener('networkStatusChange', (status) => setOnline(status.connected));
      return () => void handle.then((h) => h.remove());
    });

    const handles: Promise<PluginListenerHandle>[] = [
      NativeNavigation.addListener('tabSelect', ({ id }) => {
        const tab = TABS.find((candidate) => candidate.id === id);
        if (!tab) return;
        void Haptics.impact({ style: ImpactStyle.Light });
        // Zaten o sekmedeyken tekrar dokunmak, iOS'taki gibi sekmenin köküne döner.
        latest.current.navigate(tab.path);
      }),
      NativeNavigation.addListener('navbarBack', () => {
        const { navigate: go, pathname: current } = latest.current;
        const historyIndex = (window.history.state as { idx?: number } | null)?.idx ?? 0;
        if (historyIndex > 0) void go(-1);
        else void go(TABS.find((tab) => tab.id === chromeForPath(current).tab)?.path ?? '/');
      }),
      NativeNavigation.addListener('navbarItemTap', ({ id }) => {
        void Haptics.impact({ style: ImpactStyle.Light });
        if (id === LOGOUT_ID) latest.current.onLogout();
        if (id === LANGUAGE_ID) latest.current.setLang(latest.current.lang === 'tr' ? 'en' : 'tr');
      }),
    ];

    // Açılış ekranı ilk çubuklar kurulup ekran çizildikten sonra solar (capacitor.config.ts: launchAutoHide false).
    // requestAnimationFrame kullanılmaz: açılış ekranı WebView'ı örterken WKWebView kare geri çağrısı çalıştırmaz.
    void SplashScreen.hide();

    return () => {
      for (const handle of handles) void handle.then((h) => h.remove());
    };
  }, []);

  // Her yol, dil veya oturum değişiminde çubukları güncelle.
  useEffect(() => {
    const chrome = chromeForPath(pathname);
    const rightItems: NativeNavigationBarButton[] = [
      {
        id: LANGUAGE_ID,
        accessibilityLabel: t('common.language'),
        icon: { ios: { sfSymbol: 'globe' } },
      },
    ];
    if (user && chrome.tab === 'studio' && chrome.isRoot) {
      rightItems.push({
        id: LOGOUT_ID,
        accessibilityLabel: t('nav.logout'),
        icon: { ios: { sfSymbol: 'rectangle.portrait.and.arrow.right' } },
      });
    }

    lastNavbar = {
      // Ana sayfada başlık yazısı yok: marka, sayfanın üstündeki Lens logosudur (Layout.tsx NativeLayout).
      title: chrome.title ? t(chrome.title) : '',
      large: chrome.isRoot && chrome.title !== null,
      animated: true,
      backButton: { visible: !chrome.isRoot },
      rightItems,
      colors: { tint: BRAND_TINT },
    };
    lastTabbar = {
      selectedId: chrome.tab,
      labelVisibilityMode: 'labeled',
      colors: { dynamic: true, tint: BRAND_TINT },
      tabs: TABS.map((tab) => ({
        id: tab.id,
        title: t(tab.title),
        icon: { ios: { sfSymbol: tab.symbol } },
        selectedIcon: { ios: { sfSymbol: tab.selectedSymbol } },
      })),
    };
    applyChrome();
  }, [pathname, lang, user, t]);

  // Yeni ekran her zaman en üstten başlar (native yığındaki gibi).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  const online = useSyncExternalStore(onlineManager.subscribe.bind(onlineManager), () => onlineManager.isOnline());
  if (online) return null;
  return (
    <div role="status" className="sticky top-(--cap-native-navigation-top) z-30 bg-ink px-4 py-2 text-center text-xs font-medium text-white">
      {t('nav.offline')}
    </div>
  );
}
