import { randomUUID } from 'node:crypto';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { FEAST_ACCESS_LEVELS, type FeastRestaurant } from '../../shared/feast';
import { ASSET_KINDS, type GenerationRequest, type ListingNeed, type MediaRef, type VideoOptions } from '../../shared/schemas';
import { GENERATION_KINDS, GENERATION_STATUSES } from '../../shared/types';
import { HOOK_FORMATS, HOOK_TYPES } from '../../shared/hooks';

/** Üretim anında çözümlenmiş referans (panelden sürüklenen öğe). */
export interface ResolvedReference {
  type: MediaRef['type'];
  id: string;
  /** Prompt'ta kullanılacak ad, ör. ürün adı veya dosya adı */
  label: string;
  description: string | null;
  /** media klasörüne relatif yol veya http(s) URL; görseli olmayan ürünlerde null */
  media: string | null;
  mimeType: string | null;
}

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => randomUUID());

const timestamp = (name: string) => integer(name, { mode: 'timestamp_ms' });
const createdAt = () =>
  timestamp('created_at')
    .notNull()
    .$defaultFn(() => new Date());

/** İçerik üreticileri (ve isteyen restoran sahipleri) — tek tip hesap. */
export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: createdAt(),
});

/** Restoran sahiplerinin hesapsız açtığı ilanlar. Yönetim, gizli token ile yapılır. */
export const listings = sqliteTable(
  'listings',
  {
    id: id(),
    restaurantName: text('restaurant_name').notNull(),
    contactName: text('contact_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    city: text('city').notNull(),
    description: text('description').notNull(),
    needs: text('needs', { mode: 'json' }).$type<ListingNeed[]>().notNull(),
    budget: text('budget'),
    status: text('status', { enum: ['open', 'closed'] })
      .notNull()
      .default('open'),
    manageTokenHash: text('manage_token_hash').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('listings_status_idx').on(t.status, t.createdAt)],
);

/** Bir kullanıcının feast-api-key ile bağladığı restoran projesi. */
export const projects = sqliteTable(
  'projects',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    /** AES-256-GCM ile şifreli feast-api-key — istemciye asla gönderilmez */
    feastApiKeyEnc: text('feast_api_key_enc').notNull(),
    feastApiKeyHint: text('feast_api_key_hint').notNull(),
    /** GET /me ile gelen feast hesap id'si (migration öncesi satırlarda 0) */
    feastAccountId: integer('feast_account_id').notNull().default(0),
    /** Anahtarın yetkisi: read → yazamaz, content_creator → görsel/kampanya, read_write → hepsi */
    feastAccess: text('feast_access', { enum: FEAST_ACCESS_LEVELS })
      .notNull()
      .default('read_write'),
    /** feast'ten çekilen restoran bilgisi (logo, saatler, menü teması...) */
    restaurant: text('restaurant', { mode: 'json' }).$type<FeastRestaurant>().notNull(),
    lastSyncedAt: timestamp('last_synced_at')
      .notNull()
      .$defaultFn(() => new Date()),
    createdAt: createdAt(),
    updatedAt: timestamp('updated_at')
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index('projects_user_idx').on(t.userId)],
);

/** feast menüsünden senkronlanan ürünler. */
export const products = sqliteTable(
  'products',
  {
    id: id(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    feastProductId: text('feast_product_id').notNull(),
    /** feast ürün id'leri yalnızca menü içinde tekildir; PATCH için menü id'si gerekir */
    feastMenuId: integer('feast_menu_id').notNull().default(0),
    name: text('name').notNull(),
    description: text('description'),
    category: text('category'),
    price: real('price'),
    currency: text('currency'),
    feastImageUrl: text('feast_image_url'),
    badges: text('badges', { mode: 'json' }).$type<string[]>().notNull().default([]),
    allergens: text('allergens', { mode: 'json' }).$type<string[]>().notNull().default([]),
    /** Kullanıcının yüklediği kaynak fotoğraf (media klasörüne göre relatif yol) */
    sourceImagePath: text('source_image_path'),
    selectedGenerationId: text('selected_generation_id'),
    publishedGenerationId: text('published_generation_id'),
    publishedAt: timestamp('published_at'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('products_project_menu_feast_uq').on(t.projectId, t.feastMenuId, t.feastProductId)],
);

/** Sosyal medya / feast kampanyaları. */
export const campaigns = sqliteTable(
  'campaigns',
  {
    id: id(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description'),
    startsAt: text('starts_at'),
    endsAt: text('ends_at'),
    selectedImageGenerationId: text('selected_image_generation_id'),
    feastCampaignId: text('feast_campaign_id'),
    /** feast'ten okunan kampanyanın mevcut görseli */
    feastImageUrl: text('feast_image_url'),
    /** content_creator anahtarıyla oluşturulan kampanya feast'te sahibin onayını bekliyor */
    feastPendingApproval: integer('feast_pending_approval', { mode: 'boolean' }).notNull().default(false),
    publishedAt: timestamp('published_at'),
    createdAt: createdAt(),
  },
  (t) => [
    index('campaigns_project_idx').on(t.projectId),
    // feast_campaign_id NULL olan (yerel) kampanyalar SQLite'ta tekillik kontrolüne girmez.
    uniqueIndex('campaigns_project_feast_uq').on(t.projectId, t.feastCampaignId),
  ],
);

/** Projenin içerik kütüphanesine yüklenen görsel / video / ses dosyaları. */
export const assets = sqliteTable(
  'assets',
  {
    id: id(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: ASSET_KINDS }).notNull(),
    /** Orijinal dosya adı */
    name: text('name').notNull(),
    /** media klasörüne relatif yol */
    path: text('path').notNull(),
    mimeType: text('mime_type').notNull(),
    size: integer('size').notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('assets_project_idx').on(t.projectId)],
);

/** Her fal üretim isteği (ürün görseli, kampanya görseli, kampanya videosu). */
export const generations = sqliteTable(
  'generations',
  {
    id: id(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    productId: text('product_id').references(() => products.id, { onDelete: 'cascade' }),
    campaignId: text('campaign_id').references(() => campaigns.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: GENERATION_KINDS }).notNull(),
    mode: text('mode', { enum: ['normal', 'advanced'] }).notNull(),
    request: text('request', { mode: 'json' }).$type<GenerationRequest>().notNull(),
    videoOptions: text('video_options', { mode: 'json' }).$type<VideoOptions>(),
    /** Modele gönderilen nihai prompt */
    prompt: text('prompt').notNull(),
    /** Kaynak görsel: media klasörüne relatif yol veya http(s) URL */
    sourceImage: text('source_image'),
    /** Panelden eklenen referanslar (görsel/video/ses/ürün) */
    references: text('references', { mode: 'json' }).$type<ResolvedReference[]>(),
    /** Model kataloğundaki anahtar (src/server/config/models.ts) */
    modelKey: text('model_key'),
    /** Gönderilen fal endpoint id'si (durum takibinde kullanılır) */
    modelId: text('model_id'),
    /** main: ana model, audio: video için opsiyonel ses aşaması */
    stage: text('stage', { enum: ['main', 'audio'] })
      .notNull()
      .default('main'),
    falRequestId: text('fal_request_id'),
    falInput: text('fal_input', { mode: 'json' }).$type<Record<string, unknown>>(),
    status: text('status', { enum: GENERATION_STATUSES }).notNull().default('queued'),
    /** Art arda geçici sağlayıcı hatası sayısı; başarılı çağrıda sıfırlanır */
    attempts: integer('attempts').notNull().default(0),
    /** media klasörüne relatif çıktı yolu */
    outputPath: text('output_path'),
    /** fal CDN URL'i (feast'e gönderimde public URL olarak kullanılabilir) */
    remoteUrl: text('remote_url'),
    mimeType: text('mime_type'),
    error: text('error'),
    createdAt: createdAt(),
    startedAt: timestamp('started_at'),
    completedAt: timestamp('completed_at'),
  },
  (t) => [
    index('generations_project_idx').on(t.projectId),
    index('generations_status_idx').on(t.status),
  ],
);

/**
 * fal'a gönderilen her istek ve gerçek maliyeti. Proje harcaması buradan toplanır;
 * üretim veya ürün silinse de kayıt kalır (generation_id boşa düşer).
 */
export const falRequests = sqliteTable(
  'fal_requests',
  {
    /** fal request id */
    id: text('id').primaryKey(),
    projectId: text('project_id')
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    generationId: text('generation_id').references(() => generations.id, { onDelete: 'set null' }),
    endpointId: text('endpoint_id').notNull(),
    /** generation: ana model, audio: videoya ses aşaması, product_text: vision ile metin önerisi */
    purpose: text('purpose', { enum: ['generation', 'audio', 'product_text'] }).notNull(),
    /** fal billing-events `cost_estimate_nano_usd`; null = henüz öğrenilmedi */
    costNanoUsd: integer('cost_nano_usd'),
    costCheckedAt: timestamp('cost_checked_at'),
    createdAt: createdAt(),
  },
  (t) => [index('fal_requests_project_idx').on(t.projectId), index('fal_requests_cost_idx').on(t.costNanoUsd)],
);

/**
 * Trend hattının topladığı reklam / gönderi örnekleri (services/trends). Kaynak başına dış kimlik tekildir,
 * böylece her yenilemede aynı örnek güncellenir. hookType vision analizinden sonra dolar.
 */
export const TREND_SOURCES = ['curated', 'meta_ad_library', 'tiktok_top_ads', 'manual'] as const;
export type TrendSource = (typeof TREND_SOURCES)[number];

export interface HookSignalMetrics {
  /** Reklamın yayında kaldığı gün sayısı: uzun süren reklam, işe yarayan reklamın en güvenilir genel göstergesi */
  runDays?: number;
  reachLower?: number;
  reachUpper?: number;
  views?: number;
  likes?: number;
}

export interface HookSignalAnalysis {
  whyItWorks: string;
  sound: string;
  pacing: string;
  tags: string[];
}

export const hookSignals = sqliteTable(
  'hook_signals',
  {
    id: id(),
    source: text('source', { enum: TREND_SOURCES }).notNull(),
    externalId: text('external_id').notNull(),
    /** Örneğin kaynaktaki sayfası (ör. Ad Library kaydı) */
    url: text('url'),
    /** Video veya görselin doğrudan adresi; analiz bunun karesinden yapılır */
    mediaUrl: text('media_url'),
    thumbnailUrl: text('thumbnail_url'),
    caption: text('caption'),
    advertiser: text('advertiser'),
    country: text('country'),
    format: text('format', { enum: HOOK_FORMATS }),
    startedAt: timestamp('started_at'),
    lastSeenAt: timestamp('last_seen_at'),
    metrics: text('metrics', { mode: 'json' }).$type<HookSignalMetrics>().notNull().default({}),
    hookType: text('hook_type', { enum: HOOK_TYPES }),
    /** İlk 1-3 saniyede ne olduğu (analizden ya da küratörden) */
    hookDescription: text('hook_description'),
    analysis: text('analysis', { mode: 'json' }).$type<HookSignalAnalysis>(),
    analyzedAt: timestamp('analyzed_at'),
    analysisError: text('analysis_error'),
    /** 0-1 arası performans + tazelik puanı (services/trends/score.ts) */
    score: real('score').notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('hook_signals_source_external_idx').on(t.source, t.externalId),
    index('hook_signals_hook_idx').on(t.hookType),
    index('hook_signals_analyzed_idx').on(t.analyzedAt),
  ],
);

export type User = typeof users.$inferSelect;
export type Listing = typeof listings.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Generation = typeof generations.$inferSelect;
export type NewGeneration = typeof generations.$inferInsert;
export type FalRequest = typeof falRequests.$inferSelect;
export type HookSignal = typeof hookSignals.$inferSelect;
export type NewHookSignal = typeof hookSignals.$inferInsert;
