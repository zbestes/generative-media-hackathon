import type { FeastAccount, FeastCampaign, FeastProduct, FeastRestaurant } from '../../../shared/feast';

/** feast'e gönderilecek medya (presigned upload geldiğinde kullanılacak). */
export interface FeastMediaPayload {
  /** Dışarıdan erişilebilir URL (fal CDN veya APP_URL/media/...) */
  publicUrl: string | null;
  /** Sunucudaki dosyanın mutlak yolu */
  localPath: string;
  mimeType: string;
}

export interface FeastCampaignInput {
  title: string;
  description: string | null;
  startsAt: string | null;
  endsAt: string | null;
  image: FeastMediaPayload;
}

/** PATCH /menus/{id}/items/{item_id} ile yazılabilen metin alanları. */
export interface FeastProductTextPatch {
  description?: string;
  badges?: string[];
  allergens?: string[];
}

/**
 * feast-api sözleşmesi. Tüm uygulama yalnızca bu arayüzü kullanır;
 * mock ve gerçek (HTTP) implementasyon FEAST_API_MODE ile seçilir.
 */
export interface FeastClient {
  /** Anahtarı doğrular: hesap ve yetki (GET /me). */
  getAccount(): Promise<FeastAccount>;
  /** Hesabın ilk restoranı; hesapta restoran yoksa hesap adından türetilir. */
  getRestaurant(): Promise<FeastRestaurant>;
  /** Hesabın tüm menülerindeki ürünler. */
  listProducts(): Promise<FeastProduct[]>;
  listCampaigns(): Promise<FeastCampaign[]>;
  /** Ürünün metin alanlarını günceller. `idempotencyKey` aynı işlemin tekrarında aynı olmalı. */
  updateProductText(menuId: number, feastProductId: string, patch: FeastProductTextPatch, idempotencyKey: string): Promise<void>;
  /** feast API v1 görsel yüklemeyi desteklemez; canlı modda FEAST_MEDIA_UNSUPPORTED fırlatır. */
  updateProductImage(menuId: number, feastProductId: string, image: FeastMediaPayload): Promise<void>;
  /** feast API v1'de kampanyalar salt okunur; canlı modda FEAST_MEDIA_UNSUPPORTED fırlatır. */
  createCampaign(input: FeastCampaignInput): Promise<{ id: string }>;
}
