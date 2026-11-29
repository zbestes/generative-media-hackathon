import { Capacitor } from '@capacitor/core';

/** iOS uygulamasının içinde mi çalışıyoruz? Web'de false; tüm native davranışlar bu bayrağa bağlıdır. */
export const isNativeApp = Capacitor.isNativePlatform();

// Uygulamada sayfa yakınlaştırılmaz (native uygulama gibi). Web'de erişilebilirlik için iki parmak yakınlaştırması kalır.
if (isNativeApp) {
  document
    .querySelector('meta[name="viewport"]')
    ?.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
}

/**
 * API ve /media'nın kökeni. Web'de boş (aynı köken). Uygulamada SPA capacitor://localhost'tan sunulduğu için
 * sunucu adresi derleme anında VITE_API_ORIGIN ile verilir (`npm run build:ios`, bkz. .env.ios).
 */
export const apiOrigin: string = isNativeApp ? requiredOrigin(import.meta.env.VITE_API_ORIGIN) : '';

function requiredOrigin(value: string | undefined): string {
  // Sessizce capacitor://localhost'a istek atmak yerine yüksek sesle kır: yanlış derlenmiş paket hemen görünür.
  if (!value) throw new Error('VITE_API_ORIGIN is not set; build the iOS bundle with `npm run build:ios`.');
  return new URL(value).origin;
}
