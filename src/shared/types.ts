import type { FeastRestaurant } from './feast';
import type { AssetKind, ListingNeed } from './schemas';

export const GENERATION_KINDS = ['product_image', 'campaign_image', 'campaign_video'] as const;
export type GenerationKind = (typeof GENERATION_KINDS)[number];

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

export interface ProjectSummaryDTO {
  id: string;
  name: string;
  restaurantName: string;
  restaurantLogoUrl: string | null;
  feastApiKeyHint: string;
  productCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetailDTO {
  id: string;
  name: string;
  feastApiKeyHint: string;
  restaurant: FeastRestaurant;
  lastSyncedAt: string;
  createdAt: string;
  products: ProductDTO[];
  campaigns: CampaignDTO[];
  /** En yeniden eskiye */
  assets: AssetDTO[];
}

export function isGenerationPending(status: GenerationStatus): boolean {
  return status === 'queued' || status === 'running';
}
