/**
 * feast platformundaki restoran verisinin uygulama içi (normalize edilmiş) hali.
 * Gerçek feast-api response formatı netleşince src/server/services/feast/http.ts
 * içindeki mapping fonksiyonları bu tiplere dönüştürecek.
 */
export const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type WeekDay = (typeof WEEK_DAYS)[number];

export interface FeastOpeningHour {
  day: WeekDay;
  /** "HH:mm" */
  open: string | null;
  /** "HH:mm" */
  close: string | null;
  closed: boolean;
}

export interface FeastMenuTheme {
  primaryColor: string | null;
  secondaryColor: string | null;
  fontFamily: string | null;
  /** Serbest metin stil tarifi, ör. "modern, minimal, ahşap tonlar" */
  style: string | null;
}

export interface FeastRestaurant {
  id: string;
  name: string;
  description: string | null;
  cuisine: string | null;
  logoUrl: string | null;
  coverImageUrl: string | null;
  address: string | null;
  phone: string | null;
  openingHours: FeastOpeningHour[];
  menuTheme: FeastMenuTheme;
  socials: Record<string, string>;
}

/** Anahtarın ait olduğu feast hesabı (GET /me). */
export interface FeastAccount {
  id: number;
  businessName: string;
  access: FeastAccess;
}

/**
 * feast anahtar erişim seviyeleri:
 *  - read:            yalnızca okuma
 *  - content_creator: görsel yükleme + kampanya oluşturma (kampanyalar sahibin onayını bekler); menü metni yazamaz
 *  - read_write:      menü metni, görsel ve kampanya dahil her şey
 */
export const FEAST_ACCESS_LEVELS = ['read', 'content_creator', 'read_write'] as const;
export type FeastAccess = (typeof FEAST_ACCESS_LEVELS)[number];

/** Görsel yükleme ve kampanya oluşturma (image.write + campaign.create) */
export const canPublishFeastMedia = (access: FeastAccess) => access !== 'read';
/** Menü metni yazma (menu.write) */
export const canWriteFeastMenu = (access: FeastAccess) => access === 'read_write';

export interface FeastProduct {
  /** Menü içinde tekil ürün id'si (feast item id) */
  id: string;
  /** Ürünün ait olduğu feast menüsü. Ürün id'leri yalnızca menü içinde tekildir. */
  menuId: number;
  name: string;
  description: string | null;
  category: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  badges: string[];
  allergens: string[];
}

/** feast'te tanımlı kampanya (GET /campaigns). API ile oluşturulabilir; düzenlenemez/silinemez. */
export interface FeastCampaign {
  id: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  /** YYYY-MM-DD */
  startsAt: string | null;
  endsAt: string | null;
  /** content_creator anahtarıyla oluşturulan kampanyalar sahibi onaylayana kadar pasiftir */
  pendingApproval: boolean;
}

/** POST /campaigns sınırları */
export const FEAST_CAMPAIGN_TITLE_MAX = 80;
export const FEAST_CAMPAIGN_DESCRIPTION_MAX = 300;

/** feast API'nin kabul ettiği rozetler (feast-api.md, "Item" tablosu). */
export const FEAST_BADGES = [
  'halal', 'vegan', 'vegetarian', 'gluten_free', 'dairy_free', 'organic',
  'sugar_free', 'spicy', 'extra_spicy', 'new', 'popular', 'chef_special',
] as const;

/** feast API'nin kabul ettiği alerjenler (AB-14). */
export const FEAST_ALLERGENS = [
  'gluten', 'crustaceans', 'eggs', 'fish', 'peanuts', 'soybeans', 'milk',
  'tree_nuts', 'celery', 'mustard', 'sesame', 'sulphur_dioxide', 'lupin', 'molluscs',
] as const;
