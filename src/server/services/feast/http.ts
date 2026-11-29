import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  FEAST_ACCESS_LEVELS,
  WEEK_DAYS,
  type FeastAccount,
  type FeastCampaign,
  type FeastOpeningHour,
  type FeastProduct,
  type FeastRestaurant,
} from '../../../shared/feast';
import { HttpError } from '../../lib/http-error';
import type {
  FeastCampaignInput,
  FeastClient,
  FeastCreatedCampaign,
  FeastMediaPayload,
  FeastProductTextPatch,
} from './types';

/**
 * Gerçek feast-api istemcisi (v1).
 * Kaynak: https://feast.tr/developers/feast-api.md ve /api/v1/openapi.json
 *
 * - Kimlik: `Authorization: Bearer fk_live_…`
 * - Hatalar `error.code` ile ayrılır (mesaj metni değişebilir, kullanıcıya iletilmez).
 * - Okumalar 429'da `Retry-After` kadar bekleyip yeniden denenir; yazmalar `Idempotency-Key` taşır.
 * - Görseller: POST /uploads → presigned URL'e PUT (API anahtarı gönderilmez) → image_key ile bağla.
 */

const REQUEST_TIMEOUT_MS = 15_000;
const MAX_READ_RETRIES = 2;
/** 429'da en fazla bu kadar beklenir; daha uzunsa hata kullanıcıya döner. */
const MAX_RETRY_WAIT_MS = 5_000;

// feast yanıtları sistem sınırıdır: yalnızca kullandığımız alanlar doğrulanır, bilinmeyenler yok sayılır.
const meSchema = z.object({
  account: z.object({ id: z.number(), business_name: z.string() }),
  key: z.object({ access: z.enum(FEAST_ACCESS_LEVELS) }),
});

const workingDaySchema = z.object({
  is_open: z.boolean().optional(),
  open: z.string().nullish(),
  close: z.string().nullish(),
});

const restaurantSchema = z.object({
  id: z.number(),
  name: z.string(),
  address: z.string().nullish(),
  phone: z.string().nullish(),
  about: z.string().nullish(),
  tags: z.array(z.string()).nullish(),
  working_hours: z.record(z.string(), workingDaySchema.nullable()).nullish(),
  profile_picture_url: z.string().nullish(),
  menu_utilities: z
    .object({
      socials: z.record(z.string(), z.string()).nullish(),
      appearance: z.object({ accent: z.string().nullish() }).nullish(),
    })
    .nullish(),
});

const itemSchema = z.object({
  id: z.number(),
  name: z.string(),
  description: z.string().nullish(),
  price: z.string().nullish(),
  badges: z.array(z.string()).nullish(),
  allergens: z.array(z.string()).nullish(),
  item_picture_url: z.string().nullish(),
});

const menuSchema = z.object({
  id: z.number(),
  content: z.object({
    categories: z.array(z.object({ name: z.string(), items: z.array(itemSchema) })),
  }),
});

const campaignSchema = z.object({
  id: z.number(),
  title: z.string(),
  description: z.string().nullish(),
  image_url: z.string().nullish(),
  start_date: z.string().nullish(),
  end_date: z.string().nullish(),
  pending_approval: z.boolean().nullish(),
});

/** POST /uploads yanıtı: presigned yükleme bileti */
const uploadSchema = z.object({
  image_key: z.string(),
  upload_url: z.string(),
  method: z.string(),
  headers: z.record(z.string(), z.string()).default({}),
});

type UploadPurpose = 'item_image' | 'campaign_image' | 'restaurant_picture';

const listOf = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });

const errorBodySchema = z.object({
  error: z.object({ code: z.string(), details: z.record(z.string(), z.unknown()).optional() }),
});

/** feast `error.code` → uygulama hatası. Kullanıcıya feast'in mesaj metni gönderilmez. */
const ERROR_MAP: Record<string, { status: number; code: string; message: string }> = {
  missing_api_key: { status: 400, code: 'FEAST_INVALID_KEY', message: 'feast-api-key rejected' },
  invalid_api_key: { status: 400, code: 'FEAST_INVALID_KEY', message: 'feast-api-key rejected' },
  plan_required: { status: 400, code: 'FEAST_PLAN_REQUIRED', message: 'feast account needs a paid plan' },
  account_unavailable: { status: 400, code: 'FEAST_ACCOUNT_UNAVAILABLE', message: 'feast account is unavailable' },
  insufficient_scope: { status: 403, code: 'FEAST_INSUFFICIENT_SCOPE', message: 'feast-api-key lacks the permission for this action' },
  campaign_limit_reached: { status: 403, code: 'FEAST_CAMPAIGN_LIMIT', message: 'feast plan campaign limit reached' },
  rate_limited: { status: 429, code: 'FEAST_RATE_LIMITED', message: 'feast-api rate limit reached' },
  not_found: { status: 404, code: 'FEAST_NOT_FOUND', message: 'feast resource not found' },
  restaurant_not_found: { status: 404, code: 'FEAST_NOT_FOUND', message: 'feast restaurant not found' },
  menu_not_found: { status: 404, code: 'FEAST_NOT_FOUND', message: 'feast menu not found' },
  item_not_found: { status: 404, code: 'FEAST_NOT_FOUND', message: 'feast item not found' },
  campaign_not_found: { status: 404, code: 'FEAST_NOT_FOUND', message: 'feast campaign not found' },
  validation_error: { status: 400, code: 'FEAST_VALIDATION_ERROR', message: 'feast rejected the values' },
  // Yüklenen görsel bağlanamadı (süresi geçti, PUT başarısız, yanlış amaç…): yeniden yükleme gerekir.
  unknown_image_key: { status: 502, code: 'FEAST_UPLOAD_FAILED', message: 'feast did not accept the uploaded image' },
  precondition_failed: { status: 409, code: 'FEAST_CONFLICT', message: 'feast menu changed meanwhile' },
  idempotency_key_reused: { status: 409, code: 'FEAST_CONFLICT', message: 'feast idempotency key reused' },
};

type FetchLike = typeof fetch;

interface RequestOptions {
  body?: unknown;
  idempotencyKey?: string;
}

export class HttpFeastClient implements FeastClient {
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;

  /** `fetchImpl` ve `sleep` test için enjekte edilir. */
  constructor(
    apiKey: string,
    baseUrl: string,
    fetchImpl: FetchLike = fetch,
    sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  ) {
    this.apiKey = apiKey;
    // `new URL('/x', base)` base'in yolunu (/api/v1) siler; bu yüzden düz birleştirme.
    this.baseUrl = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl;
    this.fetchImpl = fetchImpl;
    this.sleep = sleep;
  }

  private async request<T extends z.ZodType>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH',
    path: string,
    schema: T,
    options: RequestOptions = {},
  ): Promise<z.infer<T>> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      Accept: 'application/json',
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

    for (let attempt = 0; ; attempt += 1) {
      let res: Response;
      try {
        res = await this.fetchImpl(`${this.baseUrl}${path}`, {
          method,
          headers,
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch {
        throw new HttpError(502, 'FEAST_UNREACHABLE', 'feast-api did not respond');
      }

      if (res.ok) {
        const parsed = schema.safeParse(await res.json().catch(() => null));
        if (!parsed.success) {
          console.error(`[feast] unexpected response shape for ${method} ${path}`);
          throw new HttpError(502, 'FEAST_API_ERROR', 'feast-api returned an unexpected response');
        }
        return parsed.data;
      }

      const errorBody = errorBodySchema.safeParse(await res.json().catch(() => null));
      const feastCode = errorBody.success ? errorBody.data.error.code : 'unknown';

      // Okumalar güvenle tekrarlanabilir; yazmaları çağıran taraf aynı Idempotency-Key ile tekrarlar.
      const waitMs = Number(res.headers.get('Retry-After') ?? 1) * 1000;
      if (res.status === 429 && method === 'GET' && attempt < MAX_READ_RETRIES && waitMs <= MAX_RETRY_WAIT_MS) {
        await this.sleep(waitMs);
        continue;
      }

      console.error(`[feast] ${method} ${path} failed: ${res.status} ${feastCode}`);
      const mapped = ERROR_MAP[feastCode];
      if (mapped) {
        const details = feastCode === 'validation_error' && errorBody.success ? errorBody.data.error.details : undefined;
        throw new HttpError(mapped.status, mapped.code, mapped.message, details);
      }
      throw new HttpError(502, 'FEAST_API_ERROR', 'feast-api request failed');
    }
  }

  async getAccount(): Promise<FeastAccount> {
    const me = await this.request('GET', '/me', meSchema);
    return { id: me.account.id, businessName: me.account.business_name, access: me.key.access };
  }

  async getRestaurant(): Promise<FeastRestaurant> {
    const [{ data: restaurants }, account] = await Promise.all([
      this.request('GET', '/restaurants', listOf(restaurantSchema)),
      this.getAccount(),
    ]);
    const first = restaurants[0];
    // Hesapta restoran olmayabilir (menü tek başına var olabilir): hesap adına düş.
    return first ? mapRestaurant(first) : accountAsRestaurant(account);
  }

  async listRestaurants(): Promise<FeastRestaurant[]> {
    const { data: restaurants } = await this.request('GET', '/restaurants', listOf(restaurantSchema));
    return restaurants.map(mapRestaurant);
  }

  async listProducts(): Promise<FeastProduct[]> {
    const { data: menus } = await this.request('GET', '/menus', listOf(z.object({ id: z.number() })));
    const products: FeastProduct[] = [];
    // Menüler sırayla çekilir: okuma limiti dakikada 120, hesap başına menü sayısı küçüktür.
    for (const { id } of menus) {
      const menu = await this.request('GET', `/menus/${id}`, menuSchema);
      for (const category of menu.content.categories) {
        for (const item of category.items) products.push(mapProduct(menu.id, category.name, item));
      }
    }
    return products;
  }

  async listCampaigns(): Promise<FeastCampaign[]> {
    const { data } = await this.request('GET', '/campaigns', listOf(campaignSchema));
    return data.map((campaign) => ({
      id: String(campaign.id),
      title: campaign.title,
      description: campaign.description || null,
      imageUrl: campaign.image_url || null,
      startsAt: campaign.start_date || null,
      endsAt: campaign.end_date || null,
      pendingApproval: campaign.pending_approval ?? false,
    }));
  }

  async updateProductText(
    menuId: number,
    feastProductId: string,
    patch: FeastProductTextPatch,
    idempotencyKey: string,
  ): Promise<void> {
    await this.request('PATCH', `/menus/${menuId}/items/${encodeURIComponent(feastProductId)}`, z.unknown(), {
      body: patch,
      idempotencyKey,
    });
  }

  /**
   * Presigned yükleme: bilet al, baytları depolamaya PUT et, image_key döndür.
   * image_key yalnızca bir kez, aynı anahtarla, aynı amaçla ve 30 gün içinde bağlanabilir.
   */
  private async uploadImage(purpose: UploadPurpose, image: FeastMediaPayload): Promise<string> {
    const ticket = await this.request('POST', '/uploads', uploadSchema, {
      body: { purpose },
      idempotencyKey: randomUUID(),
    });

    let res: Response;
    try {
      // Depolamaya giden istek: API anahtarı GÖNDERİLMEZ, imza yetkidir. feast'in verdiği header'lar aynen kullanılır.
      res = await this.fetchImpl(ticket.upload_url, {
        method: ticket.method || 'PUT',
        headers: ticket.headers,
        body: new Uint8Array(image.webp),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 4),
      });
    } catch {
      throw new HttpError(502, 'FEAST_UPLOAD_FAILED', 'Image upload to feast storage did not respond');
    }
    if (!res.ok) {
      console.error(`[feast] storage upload failed: ${res.status}`);
      throw new HttpError(502, 'FEAST_UPLOAD_FAILED', 'Image upload to feast storage failed');
    }
    return ticket.image_key;
  }

  async updateProductImage(menuId: number, feastProductId: string, image: FeastMediaPayload): Promise<void> {
    const imageKey = await this.uploadImage('item_image', image);
    await this.request('PUT', `/menus/${menuId}/items/${encodeURIComponent(feastProductId)}/picture`, z.unknown(), {
      body: { image_key: imageKey },
      idempotencyKey: randomUUID(),
    });
  }

  async createCampaign(input: FeastCampaignInput): Promise<FeastCreatedCampaign> {
    const imageKey = await this.uploadImage('campaign_image', input.image);
    const created = await this.request('POST', '/campaigns', campaignSchema, {
      body: {
        title: input.title,
        ...(input.description ? { description: input.description } : {}),
        start_date: input.startsAt,
        end_date: input.endsAt,
        restaurant_ids: input.restaurantIds,
        image_key: imageKey,
      },
      idempotencyKey: randomUUID(),
    });
    return { id: String(created.id), pendingApproval: created.pending_approval ?? false };
  }
}

const DAY_KEYS: Record<(typeof WEEK_DAYS)[number], string> = {
  mon: 'monday',
  tue: 'tuesday',
  wed: 'wednesday',
  thu: 'thursday',
  fri: 'friday',
  sat: 'saturday',
  sun: 'sunday',
};

function mapOpeningHours(hours: z.infer<typeof restaurantSchema>['working_hours']): FeastOpeningHour[] {
  if (!hours) return [];
  return WEEK_DAYS.map((day) => {
    const entry = hours[DAY_KEYS[day]];
    const isOpen = Boolean(entry?.is_open);
    return { day, open: isOpen ? (entry?.open ?? null) : null, close: isOpen ? (entry?.close ?? null) : null, closed: !isOpen };
  });
}

function mapRestaurant(raw: z.infer<typeof restaurantSchema>): FeastRestaurant {
  return {
    id: String(raw.id),
    name: raw.name,
    description: raw.about || null,
    cuisine: raw.tags?.length ? raw.tags.join(' · ') : null,
    logoUrl: raw.profile_picture_url || null,
    coverImageUrl: null,
    address: raw.address || null,
    phone: raw.phone || null,
    openingHours: mapOpeningHours(raw.working_hours),
    // feast'te menü teması yoktur; tek tema verisi bilgi katmanının vurgu rengidir.
    menuTheme: {
      primaryColor: raw.menu_utilities?.appearance?.accent || null,
      secondaryColor: null,
      fontFamily: null,
      style: null,
    },
    socials: raw.menu_utilities?.socials ?? {},
  };
}

function accountAsRestaurant(account: FeastAccount): FeastRestaurant {
  return {
    id: `account-${account.id}`,
    name: account.businessName,
    description: null,
    cuisine: null,
    logoUrl: null,
    coverImageUrl: null,
    address: null,
    phone: null,
    openingHours: [],
    menuTheme: { primaryColor: null, secondaryColor: null, fontFamily: null, style: null },
    socials: {},
  };
}

function mapProduct(menuId: number, category: string, item: z.infer<typeof itemSchema>): FeastProduct {
  const price = item.price ? Number(item.price) : NaN;
  return {
    id: String(item.id),
    menuId,
    name: item.name,
    description: item.description || null,
    category,
    price: Number.isFinite(price) ? price : null,
    // feast API para birimi döndürmez; feast Türkiye'de çalışır.
    currency: 'TRY',
    imageUrl: item.item_picture_url || null,
    badges: item.badges ?? [],
    allergens: item.allergens ?? [],
  };
}
