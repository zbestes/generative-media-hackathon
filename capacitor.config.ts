import type { CapacitorConfig } from '@capacitor/cli';

// iOS uygulaması: aynı React SPA'yı (dist/client) uygulamanın içine paketler; API ve /media,
// derleme anındaki VITE_API_ORIGIN adresindeki sunucudan gelir (bkz. src/client/native/platform.ts).
// server.url kullanılmaz: Capacitor belgelerine göre o ayar yalnızca canlı yeniden yükleme içindir.
const config: CapacitorConfig = {
  appId: 'tr.feast.lens',
  appName: 'feast lens',
  webDir: 'dist/client',
  ios: {
    // Güvenli alanları native gezinme eklentisi CSS değişkenleriyle bildirir; WebView kendisi kaydırmasın.
    contentInset: 'never',
    backgroundColor: '#ffffff',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    SplashScreen: {
      // Açılış ekranı, ilk ekran çizilene kadar kalır ve main.tsx'te solarak kapanır (beyaz flaş olmasın).
      launchAutoHide: false,
      launchFadeOutDuration: 250,
      backgroundColor: '#13131a',
      showSpinner: false,
    },
    Keyboard: {
      resize: 'native',
      resizeOnFullScreen: true,
    },
    StatusBar: {
      overlaysWebView: true,
    },
  },
};

export default config;
