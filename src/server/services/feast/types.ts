import type { FeastAccount, FeastCampaign, FeastProduct, FeastRestaurant } from '../../../shared/feast';

/** feast'e yüklenecek görsel. `webp` feast kurallarına göre hazırlanmıştır (WebP, ≤2 MB; bkz. lib/image.ts). */
export interface FeastMediaPayload {
  webp: Buffer;
  /** Sunucudaki kaynak dosya (log / mock için) */
  localPath: string;
}

export interface FeastCampaignInput {
  title: string;
  description: string | null;
  /** YYYY-MM-DD */
  startsAt: string;
  endsAt: string;
  /** Kampanyanın gösterileceği restoranlar (hesaba ait olmalı) */
  restaurantIds: number[];
  image: FeastMediaPayload;
}

export interface FeastCreatedCampaign {
  id: string;
  /** content_creator anahtarlarında true: sahibi feast konsolundan onaylayana kadar yayında değil */
  pendingApproval: boolean;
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
  /** Hesabın tüm restoranları (GET /restaurants). Ana sayfa vitrini logoları buradan gelir. */
  listRestaurants(): Promise<FeastRestaurant[]>;
  /** Hesabın tüm menülerindeki ürünler. */
  listProducts(): Promise<FeastProduct[]>;
  listCampaigns(): Promise<FeastCampaign[]>;
  /** Ürünün metin alanlarını günceller (menu.write). `idempotencyKey` aynı işlemin tekrarında aynı olmalı. */
  updateProductText(menuId: number, feastProductId: string, patch: FeastProductTextPatch, idempotencyKey: string): Promise<void>;
  /** Ürün görselini değiştirir: presigned upload + PUT .../picture (image.write). */
  updateProductImage(menuId: number, feastProductId: string, image: FeastMediaPayload): Promise<void>;
  /** Görseliyle birlikte kampanya oluşturur (campaign.create + image.write). */
  createCampaign(input: FeastCampaignInput): Promise<FeastCreatedCampaign>;
}
