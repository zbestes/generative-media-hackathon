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

export interface FeastProduct {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
}
