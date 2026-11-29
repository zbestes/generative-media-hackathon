import type { Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { jwtSecret } from '../lib/crypto';
import { HttpError } from '../lib/http-error';

const COOKIE_NAME = 'fl_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * iOS uygulaması bu başlığı gönderir. WKWebView'da httpOnly cookie güvenilir değildir (capacitor:// kökeni,
 * ITP), bu yüzden yerel istemci oturum JWT'sini gövdede alır, Keychain'de tutar ve Bearer olarak yollar.
 * Web istemcisi başlığı göndermez; onun için token yalnızca httpOnly cookie'de kalır.
 */
export const NATIVE_CLIENT_HEADER = 'x-feast-client';

export function isNativeClient(req: Request): boolean {
  return req.get(NATIVE_CLIENT_HEADER) === 'ios';
}

/** Oturumu açar. Dönen token yalnızca yerel istemciye (isNativeClient) gövdede verilmelidir. */
export function issueSession(res: Response, userId: string): string {
  const token = jwt.sign({ sub: userId }, jwtSecret, { expiresIn: Math.floor(SESSION_TTL_MS / 1000) });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.APP_URL.startsWith('https://'),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
  return token;
}

export function clearSession(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

/** Authorization: Bearer <jwt> başlığındaki token; yoksa undefined. */
function bearerToken(req: Request): string | undefined {
  const header = req.get('authorization');
  if (!header) return undefined;
  const [scheme, value] = header.split(' ');
  return scheme?.toLowerCase() === 'bearer' && value ? value : undefined;
}

/** Bearer başlığında ya da cookie'de geçerli bir oturum varsa req.userId'yi doldurur; yoksa sessizce devam eder. */
export const optionalAuth: RequestHandler = (req, _res, next) => {
  const token: unknown = bearerToken(req) ?? req.cookies?.[COOKIE_NAME];
  if (typeof token === 'string' && token) {
    try {
      const payload = jwt.verify(token, jwtSecret);
      if (typeof payload === 'object' && typeof payload.sub === 'string') {
        req.userId = payload.sub;
      }
    } catch {
      // Süresi dolmuş / geçersiz token — anonim kullanıcı gibi davran.
    }
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.userId) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
  next();
};

/** requireAuth'tan sonra çağrılan handler'larda userId'yi tip güvenli almak için. */
export function currentUserId(req: { userId?: string }): string {
  if (!req.userId) throw new HttpError(401, 'UNAUTHORIZED', 'Authentication required');
  return req.userId;
}
