import { randomUUID } from 'node:crypto';
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { FEAST_ACCESS_LEVELS, type FeastRestaurant } from '../../shared/feast';
import { ASSET_KINDS, CAMPAIGN_INTENTS, type GenerationRequest, type MediaRef, type VideoOptions } from '../../shared/schemas';
import { GENERATION_KINDS, GENERATION_STATUSES } from '../../shared/types';
import { HOOK_FORMATS, HOOK_TYPES } from '../../shared/hooks';

/**
 * Video düzenleme (services/video-edit.service): kaynak videonun [start, end) aralığı kesilir ('trim') ya da o aralık,
 * sınır kareleri başlangıç/bitiş karesi verilerek yeniden üretilip yerine yerleştirilir ('regenerate').
 */
export interface VideoSegmentEdit {
  mode: 'trim' | 'regenerate';
  parentId: string;
  start: number;
  end: number;
  /** Düzenlemenin uygulandığı yazısız (ham) video, media klasörüne relatif */
  sourcePath: string;
  /** Kaynakta yazı zaten gömülüyse (ham video saklanmadan önceki eski üretimler) yazı yeniden basılmaz */
  overlayBaked: boolean;
  /** Yeniden üretim: sınır kareleri (media klasörüne relatif) */
  startFrame?: string;
  endFrame?: string;
  /** Kullanıcının o kısım için notu (Türkçe) */
  note?: string;
}

/** Üretim anında çözümlenmiş referans (panelden sürüklenen öğe). */
/** Art director'ın bir kampanya görseli için yazdığı konsept (İngilizce, prompt'a cümle olarak girer). */
export interface CampaignConcept {
  /** hero: tek yemek yakın çekim; context: masa düzeni ya da ellerle an (fal Agent önerisi, sabit eksen) */
  role: 'hero' | 'context';
  name: string;
  /** Küçük resimde okunan kampanya ipucu (ör. aynı masayı paylaşan eller) */
  cue: string;
  /** Brief'te adı geçen özel gün (ör. Yılbaşı); varsa kreatifin künyesi olur */
  occasion?: string;
  scene: string;
  light: string;
  camera: string;
  headlineSpace: string;
  /** Bu konseptte öne çıkan yemeklerin referans listesindeki sırası (0 tabanlı) */
  dishes: number[];
}

/**
 * Kampanya görseli kreatif matrisi (fal Agent'ın performans ajansı matrisi, 2026-11-28). Kapılar geçti/kaldıdır;
 * biri bile kalırsa skor 0 olur ve görsel otomatik seçilmez. Kalanlar 1-5 puanlanıp ağırlıklı skora (0-100) girer.
 */
export const CRITIQUE_CHECKS = ['dishIdentity', 'noForeignFood', 'noText', 'renderIntegrity', 'noRedFlags'] as const;
export type CritiqueCheck = (typeof CRITIQUE_CHECKS)[number];

export const CREATIVE_CRITERIA = [
  'appetiteAppeal',
  'focalClarity',
  'campaignCue',
  'thumbStop',
  'headlineZone',
  'themeConsistency',
  'lightRealism',
  'humanWarmth',
  'commercialPolish',
] as const;
export type CreativeCriterion = (typeof CREATIVE_CRITERIA)[number];

/** Eleştirmenin kararı: kapılar, 1-5 puanlar (insan yoksa humanWarmth null), ağırlıklı skor, farklar ve düzeltme. */
export interface CampaignCritique {
  pass: boolean;
  checks: Record<CritiqueCheck, boolean>;
  scores: Partial<Record<CreativeCriterion, number | null>>;
  /** 0-100; kapılardan biri kalırsa 0; puan çağrısı yanıt vermediyse null (puanlanmadı) */
  score: number | null;
  differences: string[];
  fix: string | null;
}

export interface ResolvedReference {
  type: MediaRef['type'];
  id: string;
  /** Prompt'ta kullanılacak ad, ör. ürün adı veya dosya adı */
  label: string;
  description: string | null;
  /** media klasörüne relatif yol veya http(s) URL; görseli olmayan ürünlerde null */
  media: string | null;
  mimeType: string | null;
  /** Menü görselinde özel rol: venue → yalnızca ambiyans, logo → yalnızca doğal bir yer varsa */
  menuRole?: 'venue' | 'logo';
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

/** Restoran sahipleri ve içerik üreticileri — tek tip hesap. */
export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  passwordHash: text('password_hash').notNull(),
  /** AES-256-GCM ile şifreli fal API anahtarı — üretimler kullanıcının kendi fal hesabından ödenir */
  falApiKeyEnc: text('fal_api_key_enc'),
  falApiKeyHint: text('fal_api_key_hint'),
  createdAt: createdAt(),
});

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
    /** Sihirbazdaki hazır fikir (hafta sonu, yeni yemek...): art director sahneyi buna göre kurar */
    intent: text('intent', { enum: CAMPAIGN_INTENTS }),
    /** Sahibin yazdığı somut fırsat, ör. "2 Adana alana ayran bizden"; görsele rozet olarak basılır, uydurulmaz */
    offer: text('offer'),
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
    /** Kampanya görseli: art director'ın bu görsel için yazdığı konsept (services/campaign-creative.service) */
    concept: text('concept', { mode: 'json' }).$type<CampaignConcept>(),
    /** Kampanya görseli: eleştirmenin referans fotoğraflara göre kontrolü; null = kontrol edilmedi */
    critique: text('critique', { mode: 'json' }).$type<CampaignCritique>(),
    /** Eleştiriden düşen görselin tek düzeltme denemesi: düşen üretimin kimliği */
    repairOf: text('repair_of'),
    /** Kampanya görseli: başlık, fırsat, geçerlilik ve restoran adının kodla dizildiği kompozisyon (lib/campaign-layout) */
    composedPath: text('composed_path'),
    /** Sosyal medya videosu düzenlemesi: bu sürüm başka bir videonun bir aralığı kesilerek ya da yeniden üretilerek türetildi */
    segment: text('segment', { mode: 'json' }).$type<VideoSegmentEdit>(),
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
export type Project = typeof projects.$inferSelect;
export type Product = typeof products.$inferSelect;
export type Campaign = typeof campaigns.$inferSelect;
export type Asset = typeof assets.$inferSelect;
export type Generation = typeof generations.$inferSelect;
export type NewGeneration = typeof generations.$inferInsert;
export type HookSignal = typeof hookSignals.$inferSelect;
export type NewHookSignal = typeof hookSignals.$inferInsert;
