import express from 'express';
import { count, desc, eq } from 'drizzle-orm';
import type { ProjectSummaryDTO } from '../../shared/types';
import { createProjectSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { products, projects } from '../db/schema';
import { encrypt, keyHint } from '../lib/crypto';
import { removeMedia } from '../lib/storage';
import { currentUserId } from '../middleware/auth';
import { createFeastClient } from '../services/feast';
import { projectSpendTotals } from '../services/spend.service';
import {
  fetchFeastSnapshot,
  getOwnedProject,
  getProjectDetail,
  syncProjectFromFeast,
  upsertFeastCampaigns,
  upsertProducts,
} from '../services/project.service';

/** /api/projects — tamamı requireAuth arkasında. */
export const projectsRouter = express.Router();

projectsRouter.get('/', (req, res) => {
  const userId = currentUserId(req);
  const rows = db
    .select({ project: projects, productCount: count(products.id) })
    .from(projects)
    .leftJoin(products, eq(products.projectId, projects.id))
    .where(eq(projects.userId, userId))
    .groupBy(projects.id)
    .orderBy(desc(projects.updatedAt))
    .all();

  const spend = projectSpendTotals(rows.map(({ project }) => project.id));
  const result: ProjectSummaryDTO[] = rows.map(({ project, productCount }) => ({
    id: project.id,
    name: project.name,
    restaurantName: project.restaurant.name,
    restaurantLogoUrl: project.restaurant.logoUrl,
    feastApiKeyHint: project.feastApiKeyHint,
    productCount,
    falSpendUsd: spend.get(project.id) ?? 0,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }));
  res.json({ projects: result });
});

/** feast-api-key doğrulanır, restoran bilgisi ve menü ürünleri çekilip projeye kaydedilir. */
projectsRouter.post('/', async (req, res) => {
  const userId = currentUserId(req);
  const input = createProjectSchema.parse(req.body);

  const snapshot = await fetchFeastSnapshot(createFeastClient(input.feastApiKey));

  const project = db.transaction(() => {
    const created = db
      .insert(projects)
      .values({
        userId,
        name: input.name,
        feastApiKeyEnc: encrypt(input.feastApiKey),
        feastApiKeyHint: keyHint(input.feastApiKey),
        feastAccountId: snapshot.account.id,
        feastAccess: snapshot.account.access,
        restaurant: snapshot.restaurant,
      })
      .returning()
      .get();
    upsertProducts(created.id, snapshot.feastProducts);
    upsertFeastCampaigns(created.id, snapshot.feastCampaigns);
    return created;
  });

  res.status(201).json({ project: getProjectDetail(project) });
});

projectsRouter.get('/:projectId', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  res.json({ project: getProjectDetail(project) });
});

/** Restoran bilgilerini ve menüyü feast'ten yeniden çeker. */
projectsRouter.post('/:projectId/sync', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  await syncProjectFromFeast(project);
  res.json({ project: getProjectDetail(getOwnedProject(project.id, project.userId)) });
});

projectsRouter.delete('/:projectId', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  db.delete(projects).where(eq(projects.id, project.id)).run();
  await Promise.all([removeMedia(`assets/${project.id}`), removeMedia(`generated/${project.id}`)]);
  res.status(204).end();
});
