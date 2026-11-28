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
import {
  getOwnedProject,
  getProjectDetail,
  syncProjectFromFeast,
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

  const result: ProjectSummaryDTO[] = rows.map(({ project, productCount }) => ({
    id: project.id,
    name: project.name,
    restaurantName: project.restaurant.name,
    restaurantLogoUrl: project.restaurant.logoUrl,
    feastApiKeyHint: project.feastApiKeyHint,
    productCount,
    createdAt: project.createdAt.toISOString(),
    updatedAt: project.updatedAt.toISOString(),
  }));
  res.json({ projects: result });
});

/** feast-api-key doğrulanır, restoran bilgisi ve menü ürünleri çekilip projeye kaydedilir. */
projectsRouter.post('/', async (req, res) => {
  const userId = currentUserId(req);
  const input = createProjectSchema.parse(req.body);

  const client = createFeastClient(input.feastApiKey);
  const [restaurant, feastProducts] = await Promise.all([client.getRestaurant(), client.listProducts()]);

  const project = db.transaction(() => {
    const created = db
      .insert(projects)
      .values({
        userId,
        name: input.name,
        feastApiKeyEnc: encrypt(input.feastApiKey),
        feastApiKeyHint: keyHint(input.feastApiKey),
        restaurant,
      })
      .returning()
      .get();
    upsertProducts(created.id, feastProducts);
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
  await Promise.all([removeMedia(`uploads/${project.id}`), removeMedia(`generated/${project.id}`)]);
  res.status(204).end();
});
