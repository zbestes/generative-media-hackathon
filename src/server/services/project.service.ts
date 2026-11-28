import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { FeastProduct } from '../../shared/feast';
import type { GenerationDTO, ProjectDetailDTO } from '../../shared/types';
import { env } from '../config/env';
import { db } from '../db/client';
import { assets, campaigns, generations, products, projects, type Generation, type Project } from '../db/schema';
import { decrypt } from '../lib/crypto';
import { HttpError, notFound } from '../lib/http-error';
import { absMediaPath, mediaUrl } from '../lib/storage';
import { toAssetDTO, toCampaignDTO, toGenerationDTO, toProductDTO } from './dto';
import { createFeastClient, type FeastClient, type FeastMediaPayload } from './feast';

export function getOwnedProject(projectId: string, userId: string): Project {
  const project = db
    .select()
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId)))
    .get();
  if (!project) throw notFound('Project');
  return project;
}

export function feastClientFor(project: Project): FeastClient {
  return createFeastClient(decrypt(project.feastApiKeyEnc));
}

/** feast menüsündeki ürünleri projeye ekler/günceller (yüklenen kaynak görseller ve üretimler korunur). */
export function upsertProducts(projectId: string, feastProducts: FeastProduct[]): void {
  if (feastProducts.length === 0) return;
  db.insert(products)
    .values(
      feastProducts.map((item, index) => ({
        projectId,
        feastProductId: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        price: item.price,
        currency: item.currency,
        feastImageUrl: item.imageUrl,
        sortOrder: index,
      })),
    )
    .onConflictDoUpdate({
      target: [products.projectId, products.feastProductId],
      set: {
        name: sql`excluded.name`,
        description: sql`excluded.description`,
        category: sql`excluded.category`,
        price: sql`excluded.price`,
        currency: sql`excluded.currency`,
        feastImageUrl: sql`excluded.feast_image_url`,
        sortOrder: sql`excluded.sort_order`,
      },
    })
    .run();
  // TODO: feast'ten silinen ürünler için politika belirle (şimdilik dokunulmuyor).
}

export async function syncProjectFromFeast(project: Project): Promise<void> {
  const client = feastClientFor(project);
  const [restaurant, feastProducts] = await Promise.all([client.getRestaurant(), client.listProducts()]);
  const now = new Date();
  // better-sqlite3 senkron çalışır; transaction aynı bağlantı üzerindeki tüm sorguları kapsar.
  db.transaction(() => {
    db.update(projects)
      .set({ restaurant, lastSyncedAt: now, updatedAt: now })
      .where(eq(projects.id, project.id))
      .run();
    upsertProducts(project.id, feastProducts);
  });
}

export function getProjectDetail(project: Project): ProjectDetailDTO {
  const productRows = db
    .select()
    .from(products)
    .where(eq(products.projectId, project.id))
    .orderBy(asc(products.sortOrder), asc(products.name))
    .all();
  const campaignRows = db
    .select()
    .from(campaigns)
    .where(eq(campaigns.projectId, project.id))
    .orderBy(desc(campaigns.createdAt))
    .all();
  const generationRows = db
    .select()
    .from(generations)
    .where(eq(generations.projectId, project.id))
    .orderBy(desc(generations.createdAt))
    .all();
  const assetRows = db
    .select()
    .from(assets)
    .where(eq(assets.projectId, project.id))
    .orderBy(desc(assets.createdAt))
    .all();

  const byProduct = new Map<string, GenerationDTO[]>();
  const byCampaign = new Map<string, GenerationDTO[]>();
  for (const row of generationRows) {
    const dto = toGenerationDTO(row);
    if (row.productId) byProduct.set(row.productId, [...(byProduct.get(row.productId) ?? []), dto]);
    if (row.campaignId) byCampaign.set(row.campaignId, [...(byCampaign.get(row.campaignId) ?? []), dto]);
  }

  return {
    id: project.id,
    name: project.name,
    feastApiKeyHint: project.feastApiKeyHint,
    restaurant: project.restaurant,
    lastSyncedAt: project.lastSyncedAt.toISOString(),
    createdAt: project.createdAt.toISOString(),
    products: productRows.map((p) => toProductDTO(p, byProduct.get(p.id) ?? [])),
    campaigns: campaignRows.map((c) => toCampaignDTO(c, byCampaign.get(c.id) ?? [])),
    assets: assetRows.map(toAssetDTO),
  };
}

export function getCompletedGeneration(generationId: string | null, projectId: string): Generation {
  if (!generationId) throw new HttpError(409, 'NOTHING_TO_PUBLISH', 'No generated media selected');
  const gen = db
    .select()
    .from(generations)
    .where(and(eq(generations.id, generationId), eq(generations.projectId, projectId)))
    .get();
  if (!gen) throw notFound('Generation');
  if (gen.status !== 'completed' || !gen.outputPath || !gen.mimeType) {
    throw new HttpError(409, 'GENERATION_NOT_READY', 'Generation is not completed yet');
  }
  return gen;
}

/** feast'e gönderim için medya bilgisi. Public URL olarak önce fal CDN, yoksa APP_URL kullanılır. */
export function toFeastMedia(gen: Generation): FeastMediaPayload {
  const localUrl = mediaUrl(gen.outputPath);
  const appIsPublic = !/localhost|127\.0\.0\.1/.test(env.APP_URL);
  return {
    publicUrl: gen.remoteUrl ?? (appIsPublic && localUrl ? new URL(localUrl, env.APP_URL).toString() : null),
    localPath: absMediaPath(gen.outputPath!),
    mimeType: gen.mimeType!,
  };
}
