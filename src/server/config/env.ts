import { existsSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { IntegrationMode } from '../../shared/types';

// Lokal geliştirmede .env dosyasını yükle (Docker'da değişkenler compose'dan gelir).
if (existsSync('.env')) {
  process.loadEnvFile('.env');
}

const DEV_SECRET = 'dev-only-secret-change-me-in-production';

/** Boş string'i "tanımsız" kabul eder (ör. `FEAST_API_BASE_URL=`). */
const optionalString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim() ? value.trim() : undefined));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_URL: z.url().default('http://localhost:3000'),
  DATA_DIR: z.string().default('./data'),
  APP_SECRET: z.string().min(16).default(DEV_SECRET),

  // fal.ai — sunucuda anahtar yok: live modda her kullanıcı kendi fal anahtarını hesabına ekler.
  // mock: yer tutucu görseller üretilir, anahtar gerekmez.
  FAL_API_MODE: z.enum(['mock', 'live']).default('mock'),
  // Türlerin varsayılan modelini değiştirmek için (katalog anahtarı veya endpoint id). Marka kimliğinde
  // ürün başına modeller src/shared/branding-models.ts içindedir.
  FAL_MODEL_PRODUCT_IMAGE: optionalString,
  FAL_MODEL_CAMPAIGN_IMAGE: optionalString,
  FAL_MODEL_CAMPAIGN_VIDEO: optionalString,
  FAL_MODEL_VIDEO_AUDIO: optionalString,
  FAL_MODEL_SOCIAL_IMAGE: optionalString,
  FAL_MODEL_SOCIAL_VIDEO: optionalString,
  FAL_MODEL_BRAND_CONCEPT: optionalString,
  FAL_MODEL_BRAND_MOCKUP: optionalString,
  // openrouter/router/vision üzerinden kullanılan model (metin önerisi, kampanya planı ve eleştirmeni, trend analizi).
  FAL_VISION_MODEL: z.string().default('google/gemini-2.5-flash'),
  // Ters vekil arkasındaki atlama sayısı (hız limiti gerçek istemci IP'sini görsün diye).
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  // /api'yi çağırabilecek başka kökenler (virgülle). Varsayılan: iOS uygulamasının WebView kökeni.
  CORS_ORIGINS: z
    .string()
    .default('capacitor://localhost')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),

  // feast-api — detaylar netleşene kadar mock.
  FEAST_API_MODE: z.enum(['mock', 'live']).default('mock'),
  FEAST_API_BASE_URL: optionalString,
  // Ana sayfa vitrini: bu feast hesabının restoran logoları ve menü görselleri gösterilir (yalnızca okuma).
  // Boşsa vitrin yalnızca bu uygulamada bağlanmış projelerden ve örneklerden oluşur.
  FEAST_SHOWCASE_API_KEY: optionalString,
  // Ana sayfa restoran bandı: feast mobil uygulamasının herkese açık "yakındaki restoranlar" ucu (anahtarsız, okuma).
  FEAST_PUBLIC_BASE_URL: z.url().default('https://mutfak.feast.tr'),
  // Sorgulanan noktalar "boylam,enlem;boylam,enlem". Varsayılan: Kadıköy, Beşiktaş, Şişli. Boş bırakılırsa kapalı.
  FEAST_SHOWCASE_POINTS: z
    .string()
    .default('29.0277,40.9909;29.0094,41.0422;28.9877,41.0602')
    .transform((value, ctx) =>
      value
        .split(';')
        .map((pair) => pair.trim())
        .filter(Boolean)
        .map((pair) => {
          const [lon, lat] = pair.split(',').map(Number);
          if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) {
            ctx.addIssue({ code: 'custom', message: `invalid point "${pair}" (expected "lon,lat")` });
          }
          return [lon, lat] as const;
        }),
    ),

  GENERATION_POLL_INTERVAL_MS: z.coerce.number().int().min(500).default(2500),
  // Bitmiş video aşaması (lib/video-finish.ts): yazı ve bitiş kartı ffmpeg ile bindirilir.
  FFMPEG_PATH: z.string().default('ffmpeg'),
  FFPROBE_PATH: z.string().default('ffprobe'),

  // Kanca/trend hattı (services/trends). Meta Ad Library belirteci yoksa yalnızca küratörlü kütüphane kullanılır.
  META_AD_LIBRARY_TOKEN: optionalString,
  // Virgülle ayrılmış arama terimleri ve AB ülke kodları (API ticari reklamları yalnızca AB için döndürür).
  TRENDS_SEARCH_TERMS: z.string().default('lahmacun,döner,kebap,pide,türkische restaurant,turks restaurant'),
  TRENDS_COUNTRIES: z.string().default('DE,NL,AT,BE,FR'),
  TRENDS_REFRESH_HOURS: z.coerce.number().min(1).default(24),
  // Bir turda vision/metin modeliyle etiketlenecek en fazla örnek (maliyet sınırı).
  TRENDS_ANALYZE_PER_RUN: z.coerce.number().int().min(0).max(200).default(10),
});

// `KEY=` şeklindeki boş değerleri tanımsız say (varsayılanlar devreye girsin).
const rawEnv = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
const parsed = envSchema.safeParse(rawEnv);
if (!parsed.success) {
  console.error(`[env] Geçersiz ortam değişkenleri:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

if (isProd && env.APP_SECRET === DEV_SECRET) {
  console.error('[env] Production ortamında APP_SECRET tanımlanmalı.');
  process.exit(1);
}
if (env.FEAST_API_MODE === 'live' && !env.FEAST_API_BASE_URL) {
  console.error('[env] FEAST_API_MODE=live için FEAST_API_BASE_URL gerekli.');
  process.exit(1);
}

if (process.env.FAL_KEY?.trim()) {
  console.warn('[env] FAL_KEY artık kullanılmıyor: kullanıcılar kendi fal anahtarlarını hesaplarına ekler. Gerçek üretim için FAL_API_MODE=live.');
}

export const falMode: IntegrationMode = env.FAL_API_MODE;
export const feastMode: IntegrationMode = env.FEAST_API_MODE;

const dataDir = path.resolve(env.DATA_DIR);

export const paths = {
  dataDir,
  dbFile: path.join(dataDir, 'feast-lens.db'),
  /** /media altında servis edilen kök klasör */
  mediaDir: path.join(dataDir, 'media'),
  /** /thumbs altında servis edilen küçük önizlemeler (yeniden üretilebilir önbellek) */
  thumbsDir: path.join(dataDir, 'thumbs'),
  clientDist: path.resolve('dist/client'),
  migrations: path.resolve('drizzle'),
};
