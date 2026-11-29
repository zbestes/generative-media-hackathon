import { and, asc, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { canPublishFeastMedia, type FeastCampaign, type FeastProduct } from '../../shared/feast';
import type { GenerationDTO, ProjectDetailDTO } from '../../shared/types';
import { db } from '../db/client';
import { assets, campaigns, generations, products, projects, type Generation, type Project } from '../db/schema';
import { decrypt } from '../lib/crypto';
import { HttpError, notFound } from '../lib/http-error';
import { CAMPAIGN_CARD_SIZE } from '../lib/campaign-layout';
import { toFeastWebp } from '../lib/image';
import { absMediaPath, removeMedia } from '../lib/storage';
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
}

const productKey = (menuId: number, feastProductId: string) => `${menuId}:${feastProductId}`;

/**
 * feast_menu_id eklenmeden önce kaydedilen (menü id'si 0) ürünleri feast'teki menülerine bağlar;
 * böylece temizlikte silinip üretimlerini kaybetmezler. Ürün id'si tek bir menüde geçiyorsa eşleşir.
 */
function adoptLegacyProducts(projectId: string, feastProducts: FeastProduct[]): void {
  const legacy = db
    .select({ id: products.id, feastProductId: products.feastProductId })
    .from(products)
    .where(and(eq(products.projectId, projectId), eq(products.feastMenuId, 0)))
    .all();
  if (legacy.length === 0) return;
  const existing = new Set(
    db
      .select({ menuId: products.feastMenuId, feastProductId: products.feastProductId })
      .from(products)
      .where(eq(products.projectId, projectId))
      .all()
      .map((row) => productKey(row.menuId, row.feastProductId)),
  );
  for (const row of legacy) {
    const matches = feastProducts.filter((item) => item.id === row.feastProductId && item.menuId !== 0);
    if (matches.length !== 1) continue;
    const key = productKey(matches[0].menuId, row.feastProductId);
    if (existing.has(key)) continue;
    db.update(products).set({ feastMenuId: matches[0].menuId }).where(eq(products.id, row.id)).run();
    existing.add(key);
  }
}

/**
 * feast menüsünde artık bulunmayan ürünleri siler (üretimleri cascade ile gider).
 * Silinen üretimlerin çıktı yollarını döner; dosyalar transaction bittikten sonra silinmelidir.
 * Kaynak fotoğraflar içerik kütüphanesindeki dosyalardır, onlara dokunulmaz.
 */
export function pruneProducts(projectId: string, feastProducts: FeastProduct[]): string[] {
  const keep = new Set(feastProducts.map((item) => productKey(item.menuId, item.id)));
  const stale = db
    .select({ id: products.id, menuId: products.feastMenuId, feastProductId: products.feastProductId })
    .from(products)
    .where(eq(products.projectId, projectId))
    .all()
    .filter((row) => !keep.has(productKey(row.menuId, row.feastProductId)))
    .map((row) => row.id);
  if (stale.length === 0) return [];
  const outputs = db
    .select({ path: generations.outputPath })
    .from(generations)
    .where(and(inArray(generations.productId, stale), isNotNull(generations.outputPath)))
    .all()
    .map((row) => row.path!);
  db.delete(products).where(inArray(products.id, stale)).run();
  return outputs;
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
  const removedOutputs = db.transaction(() => {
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
    adoptLegacyProducts(project.id, snapshot.feastProducts);
    upsertProducts(project.id, snapshot.feastProducts);
    upsertFeastCampaigns(project.id, snapshot.feastCampaigns);
    return pruneProducts(project.id, snapshot.feastProducts);
  });
  await Promise.all(removedOutputs.map((relPath) => removeMedia(relPath)));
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
  // Kampanya görseli feast'e başlık, fırsat, tarih ve restoran adıyla dizilmiş kreatif olarak gider (2026-11-28: temiz
  // fotoğraf gönderiliyordu ve feast'te kampanya düz bir yemek fotoğrafı gibi duruyordu). Kreatif zaten 1200x896'dır;
  // yoksa (gelişmiş mod) temiz görsel kampanya kartı ölçüsüne getirilir.
  const campaign = gen.kind === 'campaign_image';
  const localPath = absMediaPath(campaign && gen.composedPath ? gen.composedPath : gen.outputPath!);
  return { localPath, webp: await toFeastWebp(localPath, campaign ? CAMPAIGN_CARD_SIZE : undefined) };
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
