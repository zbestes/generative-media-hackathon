import { rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import type { ApiErrorBody } from '../../shared/types';

/**
 * IP başına hız limiti (bellek içi sayaç; tek container dağıtımı için yeterli).
 * Ters vekil arkasında gerçek istemci IP'si için TRUST_PROXY ayarlanmalıdır.
 */
function limiter(windowMinutes: number, limit: number): RateLimitRequestHandler {
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, res) => {
      const body: ApiErrorBody = { error: { code: 'RATE_LIMITED', message: 'Too many requests' } };
      res.status(429).json(body);
    },
  });
}

/** Giriş ve kayıt: şifre denemesi ve toplu hesap açmaya karşı. */
export const authLimiter = limiter(15, 20);
/** Hesapsız ilan açma: spam'e karşı. */
export const listingCreateLimiter = limiter(60, 5);
/** İlan yönetim token'ı denemesine karşı. */
export const listingManageLimiter = limiter(15, 20);
