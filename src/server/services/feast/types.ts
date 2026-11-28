import type { FeastProduct, FeastRestaurant } from '../../../shared/feast';

/** feast'e gönderilecek medya. Gerçek API URL mi dosya mı istiyor henüz belli değil; ikisi de sağlanır. */
export interface FeastMediaPayload {
  /** Dışarıdan erişilebilir URL (fal CDN veya APP_URL/media/...) */
  publicUrl: string | null;
  /** Sunucudaki dosyanın mutlak yolu (multipart upload gerekirse) */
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

/**
 * feast-api sözleşmesi. Tüm uygulama yalnızca bu arayüzü kullanır;
 * mock ve gerçek (HTTP) implementasyon FEAST_API_MODE ile seçilir.
 */
export interface FeastClient {
  /** Restoran bilgileri: ad, logo, açılış/kapanış saatleri, menü teması... */
  getRestaurant(): Promise<FeastRestaurant>;
  listProducts(): Promise<FeastProduct[]>;
  /** Ürünün menüdeki görselini günceller */
  updateProductImage(feastProductId: string, image: FeastMediaPayload): Promise<void>;
  /** Kampanya oluşturur (yalnızca görsel — videolar feast'e eklenemez) */
  createCampaign(input: FeastCampaignInput): Promise<{ id: string }>;
}
