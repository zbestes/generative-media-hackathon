import type {
  AssetDTO,
  CampaignDTO,
  GenerationDTO,
  ProductDTO,
  UserDTO,
} from '../../shared/types';
import type { Asset, Campaign, Generation, Product, User } from '../db/schema';
import { mediaUrl } from '../lib/storage';

const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);

export function toUserDTO(user: User): UserDTO {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    createdAt: user.createdAt.toISOString(),
    falApiKeyHint: user.falApiKeyHint,
  };
}

export function toGenerationDTO(gen: Generation): GenerationDTO {
  return {
    id: gen.id,
    kind: gen.kind,
    mode: gen.mode,
    status: gen.status,
    prompt: gen.prompt,
    modelId: gen.modelId,
    mediaUrl: mediaUrl(gen.outputPath),
    mimeType: gen.mimeType,
    error: gen.error,
    productId: gen.productId,
    campaignId: gen.campaignId,
    conceptName: gen.concept?.name ?? null,
    critique: gen.critique ? { pass: gen.critique.pass, score: gen.critique.score ?? null, differences: gen.critique.differences } : null,
    isRepair: Boolean(gen.repairOf),
    composedUrl: mediaUrl(gen.composedPath),
    edit: gen.segment ? { mode: gen.segment.mode, parentId: gen.segment.parentId, start: gen.segment.start, end: gen.segment.end } : null,
    createdAt: gen.createdAt.toISOString(),
    completedAt: iso(gen.completedAt),
  };
}

export function toProductDTO(product: Product, generations: GenerationDTO[]): ProductDTO {
  return {
    id: product.id,
    feastProductId: product.feastProductId,
    name: product.name,
    description: product.description,
    category: product.category,
    price: product.price,
    currency: product.currency,
    feastImageUrl: product.feastImageUrl,
    badges: product.badges,
    allergens: product.allergens,
    sourceImageUrl: mediaUrl(product.sourceImagePath),
    selectedGenerationId: product.selectedGenerationId,
    publishedGenerationId: product.publishedGenerationId,
    publishedAt: iso(product.publishedAt),
    generations,
  };
}

export function toAssetDTO(asset: Asset): AssetDTO {
  return {
    id: asset.id,
    kind: asset.kind,
    name: asset.name,
    mediaUrl: mediaUrl(asset.path)!,
    mimeType: asset.mimeType,
    size: asset.size,
    createdAt: asset.createdAt.toISOString(),
  };
}

export function toCampaignDTO(campaign: Campaign, generations: GenerationDTO[]): CampaignDTO {
  return {
    id: campaign.id,
    title: campaign.title,
    description: campaign.description,
    intent: campaign.intent,
    offer: campaign.offer,
    startsAt: campaign.startsAt,
    endsAt: campaign.endsAt,
    selectedImageGenerationId: campaign.selectedImageGenerationId,
    feastCampaignId: campaign.feastCampaignId,
    feastImageUrl: campaign.feastImageUrl,
    feastPendingApproval: campaign.feastPendingApproval,
    publishedAt: iso(campaign.publishedAt),
    createdAt: campaign.createdAt.toISOString(),
    generations,
  };
}
