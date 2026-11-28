import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { canPublishFeastMedia, type FeastCampaign, type FeastProduct } from '../../shared/feast';
import type { GenerationDTO, ProjectDetailDTO } from '../../shared/types';
import { db } from '../db/client';
import { assets, campaigns, generations, products, projects, type Generation, type Project } from '../db/schema';
import { decrypt } from '../lib/crypto';
import { HttpError, notFound } from '../lib/http-error';
import { toFeastWebp } from '../lib/image';
import { absMediaPath } from '../lib/storage';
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
        feastMenuId: item.menuId,
        badges: item.badges,
        allergens: item.allergens,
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
      target: [products.projectId, products.feastMenuId, products.feastProductId],
      set: {
        badges: sql`excluded.badges`,
        allergens: sql`excluded.allergens`,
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

/** feast'te tanımlı kampanyaları projeye ekler/günceller. Yerel (feast'e bağlı olmayan) kampanyalara dokunmaz. */
export function upsertFeastCampaigns(projectId: string, feastCampaigns: FeastCampaign[]): void {
  if (feastCampaigns.length === 0) return;
  db.insert(campaigns)
    .values(
      feastCampaigns.map((item) => ({
        projectId,
        feastCampaignId: item.id,
        title: item.title,
        description: item.description,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        feastImageUrl: item.imageUrl,
        feastPendingApproval: item.pendingApproval,
      })),
    )
    .onConflictDoUpdate({
      target: [campaigns.projectId, campaigns.feastCampaignId],
      set: {
        title: sql`excluded.title`,
        description: sql`excluded.description`,
        startsAt: sql`excluded.starts_at`,
        endsAt: sql`excluded.ends_at`,
        feastImageUrl: sql`excluded.feast_image_url`,
        // Sahip feast konsolunda onayladığında senkronla düşer.
        feastPendingApproval: sql`excluded.feast_pending_approval`,
      },
    })
    .run();
}

/** Bir feast anahtarıyla görülebilen her şey: proje oluşturma ve senkron aynı veriyi çeker. */
export async function fetchFeastSnapshot(client: FeastClient) {
  // getAccount önce çağrılır: geçersiz anahtar tek istekte reddedilir.
  const account = await client.getAccount();
  const [restaurant, feastProducts, feastCampaigns] = await Promise.all([
    client.getRestaurant(),
    client.listProducts(),
    client.listCampaigns(),
  ]);
  return { account, restaurant, feastProducts, feastCampaigns };
}

export async function syncProjectFromFeast(project: Project): Promise<void> {
  const snapshot = await fetchFeastSnapshot(feastClientFor(project));
  const now = new Date();
  // better-sqlite3 senkron çalışır; transaction aynı bağlantı üzerindeki tüm sorguları kapsar.
  db.transaction(() => {
    db.update(projects)
      .set({
        restaurant: snapshot.restaurant,
        feastAccountId: snapshot.account.id,
        feastAccess: snapshot.account.access,
        lastSyncedAt: now,
        updatedAt: now,
      })
      .where(eq(projects.id, project.id))
      .run();
    upsertProducts(project.id, snapshot.feastProducts);
    upsertFeastCampaigns(project.id, snapshot.feastCampaigns);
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
    feastAccess: project.feastAccess,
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
export async function toFeastMedia(gen: Generation): Promise<FeastMediaPayload> {
  if (!gen.mimeType?.startsWith('image/')) {
    throw new HttpError(400, 'VIDEO_NOT_PUBLISHABLE', 'Only images can be published to feast');
  }
  const localPath = absMediaPath(gen.outputPath!);
  return { localPath, webp: await toFeastWebp(localPath) };
}

/** Yetki kontrolü feast'e istek atmadan önce: anahtar seviyesi proje senkronunda saklanır. */
export function assertCanPublishMedia(project: Project): void {
  if (!canPublishFeastMedia(project.feastAccess)) {
    throw new HttpError(403, 'FEAST_READ_ONLY_KEY', 'feast-api-key is read-only');
  }
}

/** Kampanyanın gösterileceği feast restoran id'si (proje restoranı feast'te yoksa yayınlanamaz). */
export function feastRestaurantIds(project: Project): number[] {
  const id = Number(project.restaurant.id);
  if (!Number.isInteger(id) || id <= 0) {
    throw new HttpError(400, 'FEAST_NO_RESTAURANT', 'The feast account has no restaurant to attach the campaign to');
  }
  return [id];
}
