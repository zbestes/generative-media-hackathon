import type { FeastAccess, FeastRestaurant } from './feast';
import type { AssetKind, ListingNeed } from './schemas';

export const GENERATION_KINDS = [
  'product_image',
  'campaign_image',
  'campaign_video',
  'social_image',
  'social_video',
  'brand_concept',
  'brand_mockup',
] as const;
export type GenerationKind = (typeof GENERATION_KINDS)[number];

export function isVideoKind(kind: GenerationKind): boolean {
  return kind === 'campaign_video' || kind === 'social_video';
}

export const GENERATION_STATUSES = ['queued', 'running', 'completed', 'failed'] as const;
export type GenerationStatus = (typeof GENERATION_STATUSES)[number];

export type GenerationMode = 'normal' | 'advanced';
export type IntegrationMode = 'live' | 'mock';

// ---------------------------------------------------------------------------
// API DTO'ları (sunucu → istemci)
// ---------------------------------------------------------------------------

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export interface HealthDTO {
  ok: true;
  falMode: IntegrationMode;
  feastMode: IntegrationMode;
}

/** Modelin desteklediği parametreler — gelişmiş moddaki alanlar buna göre gösterilir. */
export interface ModelCapabilities {
  negativePrompt: boolean;
  seed: boolean;
  guidance: boolean;
  /** image-to-image'da kaynağa sadakat */
  strength: boolean;
  aspectRatio: boolean;
  /** Kaynak/referans görsel olmadan çalışmaz */
  requiresImage: boolean;
  /** Referans video olmadan çalışmaz (video düzenleme / hareket aktarımı) */
  requiresVideo: boolean;
  /** Referans ses olmadan çalışmaz (sesten video) */
  requiresAudio: boolean;
  /** Birden fazla referans görsel kabul eder */
  multiImage: boolean;
  /** Video modeli kendi sesini üretebilir */
  nativeAudio: boolean;
}

/** Gelişmiş modda seçilebilecek, bizim belirlediğimiz fal modelleri */
export interface ModelOptionDTO {
  key: string;
  label: string;
  description: string;
  endpointId: string;
  kinds: GenerationKind[];
  /** Normal modda ve seçim yapılmadığında kullanılan tür(ler) */
  defaultFor: GenerationKind[];
  capabilities: ModelCapabilities;
  /** Video modeli sesli çıktı verebilir (native ses veya sunucuda tanımlı ayrı ses modeli) */
  producesAudio: boolean;
}

/** Ana sayfa bandında gösterilen, feast'e bağlı bir restoranın logosu */
export interface RestaurantLogoDTO {
  name: string;
  logoUrl: string;
}

/** Ana sayfa vitrininde gösterilen, feast menüsünden gelen bir ürün görseli */
export interface DishImageDTO {
  name: string;
  imageUrl: string;
}

export interface UserDTO {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface ListingDTO {
  id: string;
  restaurantName: string;
  contactName: string;
  city: string;
  description: string;
  needs: ListingNeed[];
  budget: string | null;
  status: 'open' | 'closed';
  createdAt: string;
  /** Yalnızca giriş yapmış kullanıcılara gönderilir */
  email: string | null;
  phone: string | null;
}

export interface GenerationDTO {
  id: string;
  kind: GenerationKind;
  mode: GenerationMode;
  status: GenerationStatus;
  prompt: string;
  modelId: string | null;
  mediaUrl: string | null;
  mimeType: string | null;
  error: string | null;
  productId: string | null;
  campaignId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ProductDTO {
  id: string;
  feastProductId: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number | null;
  currency: string | null;
  feastImageUrl: string | null;
  badges: string[];
  allergens: string[];
  sourceImageUrl: string | null;
  selectedGenerationId: string | null;
  publishedGenerationId: string | null;
  publishedAt: string | null;
  /** En yeniden eskiye */
  generations: GenerationDTO[];
}

export interface CampaignDTO {
  id: string;
  title: string;
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  selectedImageGenerationId: string | null;
  feastCampaignId: string | null;
  feastImageUrl: string | null;
  /** feast'te sahibin onayını bekliyor (content_creator anahtarı) */
  feastPendingApproval: boolean;
  publishedAt: string | null;
  createdAt: string;
  /** En yeniden eskiye */
  generations: GenerationDTO[];
}

/** Projenin içerik kütüphanesine yüklenen dosya */
export interface AssetDTO {
  id: string;
  kind: AssetKind;
  name: string;
  mediaUrl: string;
  mimeType: string;
  size: number;
  createdAt: string;
}

/** ok: billing API okunuyor · unauthorized: anahtar faturalama yetkisiz · unknown: henüz sorulmadı · mock: fal mock modda */
export type FalSpendTracking = 'ok' | 'unauthorized' | 'unknown' | 'mock';

export interface FalSpendDTO {
  /** fal billing-events ile doğrulanmış toplam (USD) */
  totalUsd: number;
  /** Maliyeti henüz faturada görünmeyen istek sayısı */
  pendingRequests: number;
  tracking: FalSpendTracking;
}

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  restaurantName: string;
  restaurantLogoUrl: string | null;
  feastApiKeyHint: string;
  productCount: number;
  /** fal harcaması (USD) */
  falSpendUsd: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailDTO {
  id: string;
  name: string;
  feastApiKeyHint: string;
  feastAccess: FeastAccess;
  restaurant: FeastRestaurant;
  lastSyncedAt: string;
  createdAt: string;
  products: ProductDTO[];
  campaigns: CampaignDTO[];
  /** En yeniden eskiye */
  assets: AssetDTO[];
  falSpend: FalSpendDTO;
}

export function isGenerationPending(status: GenerationStatus): boolean {
  return status === 'queued' || status === 'running';
}
