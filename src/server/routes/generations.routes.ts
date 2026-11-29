import path from 'node:path';
import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { generations, type Generation, type Project } from '../db/schema';
import { HttpError, notFound } from '../lib/http-error';
import { absMediaPath } from '../lib/storage';
import { currentUserId } from '../middleware/auth';
import { toGenerationDTO } from '../services/dto';
import { deleteGeneration, regenerate } from '../services/generation.service';
import { getOwnedProject } from '../services/project.service';

/** /api/generations — requireAuth arkasında. */
export const generationsRouter = express.Router();

function getOwnedGeneration(generationId: string, userId: string): { gen: Generation; project: Project } {
  const gen = db.select().from(generations).where(eq(generations.id, generationId)).get();
  if (!gen) throw notFound('Generation');
  return { gen, project: getOwnedProject(gen.projectId, userId) };
}

generationsRouter.get('/:id', (req, res) => {
  const { gen } = getOwnedGeneration(req.params.id, currentUserId(req));
  res.json({ generation: toGenerationDTO(gen) });
});

/** Yalnızca üretimi siler (ürün / kampanya kalır). */
generationsRouter.delete('/:id', async (req, res) => {
  const { gen } = getOwnedGeneration(req.params.id, currentUserId(req));
  await deleteGeneration(gen);
  res.status(204).end();
});

/** Aynı prompt ve ayarlarla yeni bir üretim başlatır. */
generationsRouter.post('/:id/regenerate', (req, res) => {
  const { gen, project } = getOwnedGeneration(req.params.id, currentUserId(req));
  res.status(202).json({ generation: toGenerationDTO(regenerate(gen, project)) });
});

/** Medyayı indirme (Content-Disposition: attachment) — özellikle kampanya videoları için. */
generationsRouter.get('/:id/download', (req, res) => {
  const { gen } = getOwnedGeneration(req.params.id, currentUserId(req));
  if (gen.status !== 'completed' || !gen.outputPath) {
    throw new HttpError(409, 'GENERATION_NOT_READY', 'Generation is not completed yet');
  }
  // Kampanya görselinde indirilen, başlık ve fırsatın basıldığı kompozisyondur (Instagram'a hazır); feast'e temiz görsel gider.
  const file = gen.composedPath ?? gen.outputPath;
  const ext = path.extname(file);
  res.download(absMediaPath(file), `feast-lens-${gen.kind.replace('_', '-')}-${gen.id.slice(0, 8)}${ext}`);
});
