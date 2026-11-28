import type { CampaignIntent } from '../../shared/schemas';

/**
 * Kampanya görselinin geçerlilik satırı, tarihlerden kodla hesaplanır (LLM tarih yazmaz; fal Agent incelemesi,
 * 2026-11-28: "work out the valid weekend dates in code"). Hafta sonu kampanyasında yalnızca aralıktaki cumartesi ve
 * pazar günleri sayılır: 28 Kasım (Cmt) – 5 Aralık (Cmt) aralığında "Hafta sonları · 28 Kasım – 5 Aralık".
 */

const DAY_MS = 86_400_000;
const monthName = new Intl.DateTimeFormat('tr-TR', { month: 'long', timeZone: 'UTC' });

/** "YYYY-MM-DD" → UTC gün başı; geçersizse null (şema zaten biçimi doğrular). */
function parseDay(value: string | null | undefined): Date | null {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(date.getTime()) ? null : date;
}

const dayMonth = (date: Date) => `${date.getUTCDate()} ${monthName.format(date)}`;

/** "3–9 Aralık" ya da "28 Kasım – 5 Aralık" (aralıkta en dash). */
function formatRange(start: Date, end: Date): string {
  if (start.getTime() === end.getTime()) return dayMonth(start);
  if (start.getUTCMonth() === end.getUTCMonth()) return `${start.getUTCDate()}–${dayMonth(end)}`;
  return `${dayMonth(start)} – ${dayMonth(end)}`;
}

export function campaignValidity(startsAt: string | null, endsAt: string | null, intent: CampaignIntent | null): string | null {
  const start = parseDay(startsAt);
  const end = parseDay(endsAt);
  if (!start || !end || end < start) return null;
  if (intent !== 'weekend') return formatRange(start, end);

  const weekendDays: Date[] = [];
  for (let t = start.getTime(); t <= end.getTime(); t += DAY_MS) {
    const day = new Date(t);
    if (day.getUTCDay() === 6 || day.getUTCDay() === 0) weekendDays.push(day);
  }
  if (!weekendDays.length) return formatRange(start, end);
  const first = weekendDays[0];
  const last = weekendDays[weekendDays.length - 1];
  const singleWeekend = last.getTime() - first.getTime() <= DAY_MS;
  if (!singleWeekend) return `Hafta sonları · ${formatRange(first, last)}`;
  if (first.getTime() === last.getTime()) return `${first.getUTCDay() === 6 ? 'Cumartesi' : 'Pazar'} · ${dayMonth(first)}`;
  return `Cmt–Paz · ${formatRange(first, last)}`;
}
