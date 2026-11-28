export function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso));
}

export function formatDateTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}

export function formatPrice(price: number | null, currency: string | null, locale: string): string | null {
  if (price === null) return null;
  try {
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currency ?? 'TRY', maximumFractionDigits: 2 }).format(price);
  } catch {
    return `${price} ${currency ?? ''}`.trim();
  }
}

/** fal harcaması: küçük tutarlar (ör. $0.035) kaybolmasın diye 1 doların altında 3 ondalık. */
export function formatUsd(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: value > 0 && value < 1 ? 3 : 2,
  }).format(value);
}
