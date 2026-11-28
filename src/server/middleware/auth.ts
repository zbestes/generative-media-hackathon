import type { RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { jwtSecret } from '../lib/crypto';
import { HttpError } from '../lib/http-error';

const COOKIE_NAME = 'fl_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function issueSession(res: Response, userId: string): void {
  const token = jwt.sign({ sub: userId }, jwtSecret, { expiresIn: Math.floor(SESSION_TTL_MS / 1000) });
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.APP_URL.startsWith('https://'),
    maxAge: SESSION_TTL_MS,
    path: '/',
  });
}

export function clearSession(res: Response): void {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

/** Cookie'de geçerli bir oturum varsa req.userId'yi doldurur; yoksa sessizce devam eder. */
export const optionalAuth: RequestHandler = (req, _res, next) => {
  const token: unknown = req.cookies?.[COOKIE_NAME];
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
