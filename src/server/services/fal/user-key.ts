import { eq } from 'drizzle-orm';
import { falMode } from '../../config/env';
import { db } from '../../db/client';
import { projects, users, type User } from '../../db/schema';
import { decrypt, encrypt, keyHint } from '../../lib/crypto';
import { HttpError, notFound } from '../../lib/http-error';
import { FalMediaProvider, mockMediaProvider, type MediaProvider } from './provider';

/**
 * Sunucuda paylaşılan bir fal anahtarı yoktur: live modda her üretim, projenin sahibi olan
 * kullanıcının kendi fal anahtarıyla gönderilir ve onun fal hesabından ödenir.
 * Anahtar AES-GCM ile şifreli saklanır, istemciye yalnızca son 4 karakteri (hint) gider.
 */

/** Şifreli değer değişmedikçe aynı istemci kullanılır (anahtar değişince cache kendiliğinden yenilenir). */
const cache = new Map<string, { enc: string; provider: MediaProvider }>();

export function falKeyRequired(): HttpError {
  return new HttpError(409, 'FAL_KEY_REQUIRED', 'Add your fal API key in account settings to generate media');
}

export function setUserFalKey(userId: string, falApiKey: string): User {
  const user = db
    .update(users)
    .set({ falApiKeyEnc: encrypt(falApiKey), falApiKeyHint: keyHint(falApiKey) })
    .where(eq(users.id, userId))
    .returning()
    .get();
  if (!user) throw notFound('User');
  cache.delete(userId);
  return user;
}

export function clearUserFalKey(userId: string): User {
  const user = db
    .update(users)
    .set({ falApiKeyEnc: null, falApiKeyHint: null })
    .where(eq(users.id, userId))
    .returning()
    .get();
  if (!user) throw notFound('User');
  cache.delete(userId);
  return user;
}

/** Kullanıcının fal sağlayıcısı. Mock modda anahtar gerekmez; live modda anahtar yoksa 409 FAL_KEY_REQUIRED. */
export function providerForUser(userId: string): MediaProvider {
  if (falMode === 'mock') return mockMediaProvider;

  const row = db.select({ enc: users.falApiKeyEnc }).from(users).where(eq(users.id, userId)).get();
  if (!row?.enc) {
    cache.delete(userId);
    throw falKeyRequired();
  }
  const cached = cache.get(userId);
  if (cached?.enc === row.enc) return cached.provider;

  const provider = new FalMediaProvider(decrypt(row.enc));
  cache.set(userId, { enc: row.enc, provider });
  return provider;
}

/** Worker için: üretimin ait olduğu projenin sahibinin sağlayıcısı. */
export function providerForProject(projectId: string): MediaProvider {
  if (falMode === 'mock') return mockMediaProvider;
  const project = db.select({ userId: projects.userId }).from(projects).where(eq(projects.id, projectId)).get();
  if (!project) throw notFound('Project');
  return providerForUser(project.userId);
}
