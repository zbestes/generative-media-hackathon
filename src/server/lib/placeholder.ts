import { BRAND_COLORS } from '../../shared/brand';
import { isVideoKind, type GenerationKind } from '../../shared/types';

const escapeXml = (value: string) =>
  value.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

function wrap(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      lines.push(current.trim());
      current = word;
      if (lines.length === maxLines) break;
    } else {
      current += ` ${word}`;
    }
  }
  if (lines.length < maxLines && current.trim()) lines.push(current.trim());
  if (lines.length === maxLines && words.join(' ').length > lines.join(' ').length) {
    lines[maxLines - 1] = `${lines[maxLines - 1].slice(0, maxChars - 1)}…`;
  }
  return lines;
}

/**
 * FAL_KEY tanımlı değilken (mock mod) üretilen yer tutucu görsel.
 * Akışın uçtan uca denenebilmesini sağlar.
 */
export function renderPlaceholderSvg(opts: { kind: GenerationKind; prompt: string; seed: string }): string {
  const { ink, red, white } = BRAND_COLORS;
  const size = isVideoKind(opts.kind)
    ? { w: 720, h: 1280 }
    : opts.kind === 'campaign_image' || opts.kind === 'social_image' || opts.kind === 'brand_mockup'
      ? { w: 864, h: 1080 }
      : { w: 1024, h: 1024 };
  const hue = [...opts.seed].reduce((acc, c) => acc + c.charCodeAt(0), 0) % 360;
  const label = isVideoKind(opts.kind) ? 'MOCK VIDEO' : 'MOCK IMAGE';
  const lines = wrap(opts.prompt, 38, 6);
  const cx = size.w / 2;
  const cy = size.h / 2 - 60;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.w}" height="${size.h}" viewBox="0 0 ${size.w} ${size.h}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${ink}"/>
      <stop offset="1" stop-color="hsl(${hue} 45% 22%)"/>
    </linearGradient>
  </defs>
  <rect width="100%" height="100%" fill="url(#bg)"/>
  <circle cx="${cx}" cy="${cy}" r="150" fill="none" stroke="${white}" stroke-opacity="0.9" stroke-width="22"/>
  <circle cx="${cx}" cy="${cy}" r="62" fill="${red}"/>
  <rect x="${cx - 110}" y="56" width="220" height="44" rx="22" fill="${red}"/>
  <text x="${cx}" y="85" text-anchor="middle" font-family="Arial, sans-serif" font-size="20" font-weight="700" fill="${white}" letter-spacing="3">${label}</text>
  ${lines
    .map(
      (line, i) =>
        `<text x="${cx}" y="${cy + 240 + i * 38}" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="${white}" fill-opacity="0.85">${escapeXml(line)}</text>`,
    )
    .join('\n  ')}
  <text x="${cx}" y="${size.h - 48}" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" font-weight="700" fill="${white}">feast<tspan fill="${red}">-lens</tspan></text>
</svg>`;
}
