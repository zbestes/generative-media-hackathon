import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { generateSocialSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { generations } from '../db/schema';
import { currentUserId } from '../middleware/auth';
import { planSocialCreative } from '../services/creative-plan.service';
import { toGenerationDTO } from '../services/dto';
import { enqueueSocialGeneration } from '../services/generation.service';
import { getOwnedProject } from '../services/project.service';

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
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const input = generateSocialSchema.parse(req.body);
  // Dinamik prompt: Gemini fotoğraflara ve notlara bakar; alınamazsa şablonla devam edilir (asla engellemez).
  const plan = await planSocialCreative(project, input.brief);
  const generation = enqueueSocialGeneration({
    project,
    brief: input.brief,
    output: input.output,
    sourceGenerationId: input.sourceGenerationId,
    plan,
  });
  res.status(202).json({ generation: toGenerationDTO(generation) });
});
