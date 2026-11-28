import { randomUUID } from 'node:crypto';
import type { FeastAccount, FeastCampaign, FeastProduct, FeastRestaurant } from '../../../shared/feast';
import { HttpError } from '../../lib/http-error';
import type { FeastCampaignInput, FeastClient, FeastCreatedCampaign, FeastMediaPayload, FeastProductTextPatch } from './types';

const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#7C2D12"/><text x="48" y="60" text-anchor="middle" font-family="Georgia, serif" font-size="40" font-weight="700" fill="#FDE68A">KÖ</text></svg>`;

const MOCK_RESTAURANT: FeastRestaurant = {
  // Gerçek feast'teki gibi sayısal id (POST /campaigns restaurant_ids için gerekli).
  id: '101',
  name: 'Köz Ocakbaşı',
  description: 'Odun ateşinde ızgara ve ev yapımı mezeler sunan mahalle ocakbaşısı.',
  cuisine: 'Türk mutfağı · Ocakbaşı',
  logoUrl: `data:image/svg+xml;utf8,${encodeURIComponent(logoSvg)}`,
  coverImageUrl: null,
  address: 'Caferağa Mah. Moda Cad. No:12, Kadıköy / İstanbul',
  phone: '+90 216 000 00 00',
  openingHours: [
    { day: 'mon', open: '11:00', close: '23:00', closed: false },
    { day: 'tue', open: '11:00', close: '23:00', closed: false },
    { day: 'wed', open: '11:00', close: '23:00', closed: false },
    { day: 'thu', open: '11:00', close: '23:00', closed: false },
    { day: 'fri', open: '11:00', close: '00:30', closed: false },
    { day: 'sat', open: '12:00', close: '00:30', closed: false },
    { day: 'sun', open: null, close: null, closed: true },
  ],
  menuTheme: {
    primaryColor: '#7C2D12',
    secondaryColor: '#FDE68A',
    fontFamily: 'Georgia',
    style: 'warm, rustic, charcoal grill, copper plates, earthy tones',
  },
  socials: { instagram: 'https://instagram.com/kozocakbasi' },
};

const MOCK_PRODUCTS: FeastProduct[] = [
  { id: 'prd_1', name: 'Adana Kebap', description: 'Zırh kıyması acılı kebap, lavaş, közlenmiş domates ve biber', category: 'Izgaralar', price: 420, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
  { id: 'prd_2', name: 'Kuzu Şiş', description: 'Marine edilmiş kuzu but, sumaklı soğan, bulgur pilavı', category: 'Izgaralar', price: 480, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
  { id: 'prd_3', name: 'Lahmacun', description: 'İnce hamur, kıymalı harç, limon ve maydanoz ile', category: 'Fırın', price: 140, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
  { id: 'prd_4', name: 'Mercimek Çorbası', description: 'Kırmızı mercimek, tereyağlı pul biber sos', category: 'Çorbalar', price: 110, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
  { id: 'prd_5', name: 'Humus', description: 'Nohut, tahin, zeytinyağı ve kırmızı biber', category: 'Mezeler', price: 130, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
  { id: 'prd_6', name: 'Künefe', description: 'Hatay peyniri, kadayıf, antep fıstığı', category: 'Tatlılar', price: 190, currency: 'TRY', imageUrl: null, menuId: 1, badges: [], allergens: [] },
];

/**
 * Geliştirme için sahte feast-api. Herhangi bir anahtar kabul edilir;
 * "invalid" ile başlayan anahtarlar geçersiz-anahtar akışını test etmek için reddedilir.
 */
export class MockFeastClient implements FeastClient {
  private readonly apiKey: string;

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  private assertKey(): void {
    if (this.apiKey.toLowerCase().startsWith('invalid')) {
      throw new HttpError(400, 'FEAST_INVALID_KEY', 'feast-api-key rejected (mock)');
    }
  }

  async getAccount(): Promise<FeastAccount> {
    this.assertKey();
    return { id: 1, businessName: MOCK_RESTAURANT.name, access: 'read_write' };
  }

  async getRestaurant(): Promise<FeastRestaurant> {
    this.assertKey();
    return structuredClone(MOCK_RESTAURANT);
  }

  async listRestaurants(): Promise<FeastRestaurant[]> {
    this.assertKey();
    return [structuredClone(MOCK_RESTAURANT)];
  }

  async listProducts(): Promise<FeastProduct[]> {
    this.assertKey();
    return structuredClone(MOCK_PRODUCTS);
  }

  async listCampaigns(): Promise<FeastCampaign[]> {
    this.assertKey();
    return [];
  }

  async updateProductText(menuId: number, feastProductId: string, patch: FeastProductTextPatch): Promise<void> {
    this.assertKey();
    console.info(`[feast:mock] updateProductText ${menuId}/${feastProductId} ← ${Object.keys(patch).join(', ')}`);
  }

  async updateProductImage(menuId: number, feastProductId: string, image: FeastMediaPayload): Promise<void> {
    this.assertKey();
    console.info(`[feast:mock] updateProductImage ${menuId}/${feastProductId} ← ${image.localPath} (${image.webp.length} B webp)`);
  }

  async createCampaign(input: FeastCampaignInput): Promise<FeastCreatedCampaign> {
    this.assertKey();
    const id = `cmp_${randomUUID().slice(0, 8)}`;
    console.info(`[feast:mock] createCampaign "${input.title}" (${id}) ${input.startsAt}→${input.endsAt} ← ${input.image.localPath}`);
    return { id, pendingApproval: false };
  }
}
