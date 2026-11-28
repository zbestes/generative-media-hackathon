import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { generateBrandingSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { generations } from '../db/schema';
import { currentUserId } from '../middleware/auth';
import { resolveReferences } from '../services/assets.service';
import { prepareLogoReference, snapshotRestaurantLogo } from '../services/brand-logo';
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
  // Konseptten üretilen mockup yalnızca konsepti kullanır; logo hazırlamaya gerek yok.
  const fromConcept = input.stage === 'mockup' && Boolean(input.sourceGenerationId);
  const usesFeastLogo = !fromConcept && input.brief.references.some((ref) => ref.type === 'restaurant_logo');
  // Logo rolündeki yüklemeler, menü fotoğrafları ve önceki üretimler düz zemine oturtulup kırpılır.
  const logoRefs = fromConcept
    ? []
    : input.brief.references.flatMap((ref) =>
        ref.role === 'logo' && ref.type !== 'restaurant_logo' ? [{ type: ref.type, id: ref.id }] : [],
      );
  const logoMedia = resolveReferences(project.id, logoRefs);
  const preparedLogos = Object.fromEntries(
    await Promise.all(
      logoMedia.map(async (ref, i) => [`${logoRefs[i].type}:${logoRefs[i].id}`, await prepareLogoReference(project.id, ref)] as const),
    ),
  );
  const generation = enqueueBrandingGeneration({
    project,
    brief: input.brief,
    stage: input.stage,
    sourceGenerationId: input.sourceGenerationId,
    restaurantLogo: usesFeastLogo ? await snapshotRestaurantLogo(project) : null,
    preparedLogos,
  });
  res.status(202).json({ generation: toGenerationDTO(generation) });
});
