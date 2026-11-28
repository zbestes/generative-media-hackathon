import type {
  AssetDTO,
  CampaignDTO,
  GenerationDTO,
  ListingDTO,
  ProductDTO,
  UserDTO,
} from '../../shared/types';
import type { Asset, Campaign, Generation, Listing, Product, User } from '../db/schema';
import { mediaUrl } from '../lib/storage';

const iso = (date: Date | null | undefined) => (date ? date.toISOString() : null);

export function toUserDTO(user: User): UserDTO {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt.toISOString() };
}

/** İletişim bilgileri (e-posta, telefon) yalnızca giriş yapmış kullanıcılara gösterilir. */
export function toListingDTO(listing: Listing, includeContact: boolean): ListingDTO {
  return {
    id: listing.id,
    restaurantName: listing.restaurantName,
    contactName: listing.contactName,
    city: listing.city,
    description: listing.description,
    needs: listing.needs,
    budget: listing.budget,
    status: listing.status,
    createdAt: listing.createdAt.toISOString(),
    email: includeContact ? listing.email : null,
    phone: includeContact ? listing.phone : null,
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
