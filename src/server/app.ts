import { existsSync } from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import type { HealthDTO, ModelOptionDTO } from '../shared/types';
import { env, falMode, feastMode, paths } from './config/env';
import { MODEL_CATALOG, toModelOptionDTO } from './config/models';
import { NATIVE_CLIENT_HEADER, optionalAuth, requireAuth } from './middleware/auth';
import { apiNotFound, errorHandler } from './middleware/error';
import { accountRouter } from './routes/account.routes';
import { assetsRouter } from './routes/assets.routes';
import { authRouter } from './routes/auth.routes';
import { brandingRouter } from './routes/branding.routes';
import { campaignsRouter } from './routes/campaigns.routes';
import { generationsRouter } from './routes/generations.routes';
import { productsRouter } from './routes/products.routes';
import { projectsRouter } from './routes/projects.routes';
import { showcaseRouter } from './routes/showcase.routes';
import { socialRouter } from './routes/social.routes';
import { trendsRouter } from './routes/trends.routes';
import { pipelinesRouter } from './routes/pipelines.routes';

export function createApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Yüklenen ve üretilen medya (UUID'li yollar).
  app.use('/media', express.static(paths.mediaDir, { maxAge: '7d', fallthrough: false }));

  // --- API -----------------------------------------------------------------
  // iOS uygulaması (capacitor://localhost) API'yi başka kökenden Bearer token ile çağırır. Cookie taşınmaz
  // (credentials: false), bu yüzden web oturumu için CSRF yüzeyi açılmaz.
  app.use(
    '/api',
    cors({
      origin: env.CORS_ORIGINS,
      allowedHeaders: ['Content-Type', 'Authorization', NATIVE_CLIENT_HEADER],
      maxAge: 600,
    }),
  );
  app.use('/api', optionalAuth);

  app.get('/api/health', (_req, res) => {
    const body: HealthDTO = { ok: true, falMode, feastMode };
    res.json(body);
  });

  /** Gelişmiş modda seçilebilecek modeller (bizim kataloğumuz) */
  app.get('/api/models', (_req, res) => {
    const models: ModelOptionDTO[] = MODEL_CATALOG.map(toModelOptionDTO);
    res.json({ models });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/account', requireAuth, accountRouter);
  app.use('/api/showcase', showcaseRouter);
  app.use('/api/projects', requireAuth, projectsRouter, productsRouter, campaignsRouter, assetsRouter, socialRouter, brandingRouter);
  app.use('/api/generations', requireAuth, generationsRouter);
  app.use('/api/trends', requireAuth, trendsRouter);
  app.use('/api/pipelines', requireAuth, pipelinesRouter);
  app.use('/api', apiNotFound);

  // --- React SPA (production build) ----------------------------------------
  const indexHtml = path.join(paths.clientDist, 'index.html');
  if (existsSync(indexHtml)) {
    app.use(express.static(paths.clientDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html')) return next();
      res.sendFile(indexHtml);
    });
  }

  app.use(errorHandler);
  return app;
}
