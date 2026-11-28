import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { generateBrandingSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { generations } from '../db/schema';
import { currentUserId } from '../middleware/auth';
import { snapshotRestaurantLogo } from '../services/brand-logo';
import { toGenerationDTO } from '../services/dto';
import { enqueueBrandingGeneration } from '../services/generation.service';
import { getOwnedProject } from '../services/project.service';

/**
 * /api/projects/:projectId/branding/... — requireAuth arkasında.
 * Marka tasarımları ürüne/kampanyaya bağlı değildir; önizlenir ve indirilir (GET /api/generations/:id/download),
 * alternatifler POST /api/generations/:id/regenerate ile üretilir.
 */
export const brandingRouter = express.Router();

const BRAND_KINDS = ['brand_concept', 'brand_mockup'] as const;
const HISTORY_LIMIT = 40;

/** Projenin son marka tasarımları, en yeniden eskiye. */
brandingRouter.get('/:projectId/branding', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const rows = db
    .select()
    .from(generations)
    .where(and(eq(generations.projectId, project.id), inArray(generations.kind, [...BRAND_KINDS])))
    .orderBy(desc(generations.createdAt))
    .limit(HISTORY_LIMIT)
    .all();
  res.json({ generations: rows.map(toGenerationDTO) });
});

/** Sihirbazdaki seçimlerden konsept veya mockup üretimini kuyruğa alır. */
brandingRouter.post('/:projectId/branding/generate', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const input = generateBrandingSchema.parse(req.body);
  const usesFeastLogo = input.brief.references.some((ref) => ref.type === 'restaurant_logo');
  const generation = enqueueBrandingGeneration({
    project,
    brief: input.brief,
    stage: input.stage,
    sourceGenerationId: input.sourceGenerationId,
    restaurantLogo: usesFeastLogo ? await snapshotRestaurantLogo(project) : null,
  });
  res.status(202).json({ generation: toGenerationDTO(generation) });
});
