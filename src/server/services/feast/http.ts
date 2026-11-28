import type { FeastProduct, FeastRestaurant } from '../../../shared/feast';
import { HttpError } from '../../lib/http-error';
import type { FeastCampaignInput, FeastClient, FeastMediaPayload } from './types';

/**
 * Gerçek feast-api istemcisi — İSKELET.
 *
 * TODO(feast-api): Dokümantasyon geldiğinde güncellenecekler:
 *   - Kimlik doğrulama header'ı (şu an: Authorization: Bearer <key>)
 *   - Endpoint yolları (aşağıdaki path'ler tahmini)
 *   - Response → FeastRestaurant / FeastProduct mapping'i
 *   - Görsel gönderimi: URL mi, multipart upload mı?
 */
export class HttpFeastClient implements FeastClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;

  constructor(apiKey: string, baseUrl: string) {
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (res.status === 401 || res.status === 403) {
      throw new HttpError(400, 'FEAST_INVALID_KEY', 'feast-api-key rejected');
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new HttpError(502, 'FEAST_API_ERROR', `feast-api ${method} ${path} failed (${res.status}) ${text.slice(0, 200)}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async getRestaurant(): Promise<FeastRestaurant> {
    const raw = await this.request<Record<string, unknown>>('GET', '/v1/restaurant');
    return mapRestaurant(raw);
  }

  async listProducts(): Promise<FeastProduct[]> {
    const raw = await this.request<unknown[]>('GET', '/v1/menu/products');
    return raw.map((item) => mapProduct(item as Record<string, unknown>));
  }

  async updateProductImage(feastProductId: string, image: FeastMediaPayload): Promise<void> {
    await this.request('PUT', `/v1/menu/products/${encodeURIComponent(feastProductId)}/image`, {
      imageUrl: image.publicUrl,
    });
  }

  async createCampaign(input: FeastCampaignInput): Promise<{ id: string }> {
    const raw = await this.request<{ id: string }>('POST', '/v1/campaigns', {
      title: input.title,
      description: input.description,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      imageUrl: input.image.publicUrl,
    });
    return { id: String(raw.id) };
  }
}

const str = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

// TODO(feast-api): gerçek alan adlarına göre düzenle.
function mapRestaurant(raw: Record<string, unknown>): FeastRestaurant {
  const theme = (raw.menuTheme ?? raw.theme ?? {}) as Record<string, unknown>;
  return {
    id: String(raw.id ?? ''),
    name: str(raw.name) ?? 'Unnamed restaurant',
    description: str(raw.description),
    cuisine: str(raw.cuisine),
    logoUrl: str(raw.logoUrl ?? raw.logo),
    coverImageUrl: str(raw.coverImageUrl ?? raw.cover),
    address: str(raw.address),
    phone: str(raw.phone),
    openingHours: Array.isArray(raw.openingHours) ? (raw.openingHours as FeastRestaurant['openingHours']) : [],
    menuTheme: {
      primaryColor: str(theme.primaryColor),
      secondaryColor: str(theme.secondaryColor),
      fontFamily: str(theme.fontFamily),
      style: str(theme.style),
    },
    socials: (raw.socials as Record<string, string>) ?? {},
  };
}

function mapProduct(raw: Record<string, unknown>): FeastProduct {
  return {
    id: String(raw.id ?? ''),
    name: str(raw.name) ?? 'Unnamed product',
    description: str(raw.description),
    category: str(raw.category),
    price: typeof raw.price === 'number' ? raw.price : null,
    currency: str(raw.currency),
    imageUrl: str(raw.imageUrl ?? raw.image),
  };
}
