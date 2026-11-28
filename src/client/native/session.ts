import { SecureStorage } from '@aparajita/capacitor-secure-storage';
import { isNativeApp } from './platform';

// Uygulamada oturum JWT'si Keychain'de durur (WKWebView'da httpOnly cookie güvenilir değil, bkz.
// src/server/middleware/auth.ts NATIVE_CLIENT_HEADER). Web'de bu modül hiçbir şey yapmaz; oturum cookie'dedir.
const TOKEN_KEY = 'session_token';
// Keychain uygulama silinince silinmez; WebView depolaması silinir. İşaret yoksa bu yeni bir kurulumdur ve
// önceki kurulumdan kalan oturum açılmamalıdır.
const INSTALL_MARKER = 'fl_installed';

let token: string | null = null;

/** Açılışta bir kez Keychain'den okunur; api() ilk istekten önce bunu bekler. */
export const sessionReady: Promise<void> = isNativeApp ? loadToken() : Promise.resolve();

async function loadToken(): Promise<void> {
  try {
    if (!localStorage.getItem(INSTALL_MARKER)) {
      await SecureStorage.remove(TOKEN_KEY);
      localStorage.setItem(INSTALL_MARKER, '1');
      return;
    }
    const stored = await SecureStorage.get(TOKEN_KEY);
    token = typeof stored === 'string' ? stored : null;
  } catch {
    token = null;
  }
}

async function dropToken(): Promise<void> {
  token = null;
  await SecureStorage.remove(TOKEN_KEY).catch(() => false);
}

/** Sunucu isteğin taşıdığı token'ı reddettiyse (401) ve o token hâlâ saklıysa siler: süresi dolmuş oturum. */
export async function dropRejectedSession(sentToken: string | null): Promise<void> {
  if (isNativeApp && sentToken !== null && sentToken === token) await dropToken();
}

/** Şu an saklı token (isteğin hangi token'la gittiğini captureSession'a bildirmek için). */
export function currentToken(): string | null {
  return token;
}

/** Yerel istemcinin her isteğe eklediği başlıklar. */
export function sessionHeaders(): Record<string, string> {
  if (!isNativeApp) return {};
  return { 'X-Feast-Client': 'ios', ...(token && { Authorization: `Bearer ${token}` }) };
}

/**
 * Oturumla ilgili yanıtları işler: giriş/kayıt gövdesindeki token'ı Keychain'e yazar ve gövdeden çıkarır,
 * çıkışta ve sunucu oturumu tanımadığında token'ı siler. Tek giriş noktası api()'dir.
 * `sentToken`: isteğin taşıdığı token. Girişten önce yola çıkmış bir /auth/me yanıtı yeni token'ı silmesin diye
 * yalnızca hâlâ saklı olan token reddedildiyse silinir.
 */
export async function captureSession(path: string, data: unknown, sentToken: string | null): Promise<unknown> {
  if (!isNativeApp) return data;
  const rejected = path === '/auth/me' && isRecord(data) && data.user === null && sentToken !== null && sentToken === token;
  if (path === '/auth/logout' || rejected) {
    await dropToken();
    return data;
  }
  if (isRecord(data) && typeof data.token === 'string') {
    const { token: issued, ...rest } = data;
    token = issued;
    // Keychain'e yazılamazsa oturum bu açılış boyunca bellekte sürer; giriş başarısız sayılmaz.
    await SecureStorage.set(TOKEN_KEY, issued).catch(() => undefined);
    return rest;
  }
  return data;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
