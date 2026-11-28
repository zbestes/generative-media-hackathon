import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { generateSocialSchema, videoRangeEditSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { generations } from '../db/schema';
import { currentUserId } from '../middleware/auth';
import { planSocialCreative } from '../services/creative-plan.service';
import { providerForUser } from '../services/fal/user-key';
import { toGenerationDTO } from '../services/dto';
import { enqueueSocialGeneration } from '../services/generation.service';
import { getOwnedProject } from '../services/project.service';
import { regenerateVideoSegment, trimVideo } from '../services/video-edit.service';
import { notFound } from '../lib/http-error';

/**
 * /api/projects/:projectId/social/... — requireAuth arkasında.
 * Sosyal medya görselleri ve videoları ürüne/kampanyaya bağlı değildir; yalnızca önizlenir ve indirilir
 * (indirme: GET /api/generations/:id/download).
 */
export const socialRouter = express.Router();

const SOCIAL_KINDS = ['social_image', 'social_video'] as const;
const HISTORY_LIMIT = 40;

/** Projenin son sosyal medya üretimleri, en yeniden eskiye. */
socialRouter.get('/:projectId/social', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const rows = db
    .select()
    .from(generations)
    .where(and(eq(generations.projectId, project.id), inArray(generations.kind, [...SOCIAL_KINDS])))
    .orderBy(desc(generations.createdAt))
    .limit(HISTORY_LIMIT)
    .all();
  res.json({ generations: rows.map(toGenerationDTO) });
});

/** Sihirbazdaki seçimlerden görsel veya video üretimini kuyruğa alır. */
socialRouter.post('/:projectId/social/generate', async (req, res) => {
  const userId = currentUserId(req);
  const project = getOwnedProject(req.params.projectId, userId);
  const input = generateSocialSchema.parse(req.body);
  // Dinamik prompt: Gemini fotoğraflara ve notlara bakar; alınamazsa şablonla devam edilir (asla engellemez).
  // Kullanıcının kendi fal anahtarıyla; anahtar yoksa burada 409 FAL_KEY_REQUIRED.
  const plan = await planSocialCreative(providerForUser(userId), project, input.brief);
  const generation = enqueueSocialGeneration({
    project,
    brief: input.brief,
    output: input.output,
    sourceGenerationId: input.sourceGenerationId,
    styleFrameId: input.styleFrameId,
    plan,
  });
  res.status(202).json({ generation: toGenerationDTO(generation) });
});

/** Projenin bir sosyal medya videosunu getirir (başka projenin ya da türün kaydı 404). */
function getSocialVideo(projectId: string, generationId: string) {
  const gen = db
    .select()
    .from(generations)
    .where(and(eq(generations.id, generationId), eq(generations.projectId, projectId)))
    .get();
  if (!gen || gen.kind !== 'social_video') throw notFound('Generation');
  return gen;
}

/** Videonun seçilen aralığını keser; yeni sürüm hemen tamamlanır (yapay zekâ yok, ücretsiz). */
socialRouter.post('/:projectId/social/videos/:generationId/trim', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const parent = getSocialVideo(project.id, req.params.generationId);
  const input = videoRangeEditSchema.parse(req.body);
  const generation = await trimVideo(project, parent, input.start, input.end);
  res.status(201).json({ generation: toGenerationDTO(generation) });
});

/** Videonun seçilen aralığını yeniden ürettirir; yeni sürüm kuyruğa alınır (yalnızca o saniyeler ücretlenir). */
socialRouter.post('/:projectId/social/videos/:generationId/regenerate-segment', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const parent = getSocialVideo(project.id, req.params.generationId);
  const input = videoRangeEditSchema.parse(req.body);
  const generation = await regenerateVideoSegment(project, parent, input.start, input.end, input.note);
  res.status(202).json({ generation: toGenerationDTO(generation) });
});
