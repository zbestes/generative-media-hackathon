/**
 * Hex rengi, görsel modeline verilebilecek İngilizce bir renk tarifine çevirir ("#7C2D12" → "deep brick red").
 * Prompt'ta hex kodu yazılırsa görsel modelleri onu sıkça görsele yazı olarak basar; kelimeyle anlatmak bunu önler.
 */
export function colorName(hex: string): string | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  const value = parseInt(match[1], 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = 60 * (((g - b) / d) % 6);
    else if (max === g) h = 60 * ((b - r) / d + 2);
    else h = 60 * ((r - g) / d + 4);
  }
  if (h < 0) h += 360;

  // Griler: siyah, beyaz, gri; sıcak ve çok açık tonlar krem.
  if (s < 0.12 || l < 0.08 || l > 0.95) {
    if (l < 0.12) return 'black';
    if (l > 0.93) return 'white';
    if (l > 0.75) return 'light grey';
    if (l < 0.3) return 'charcoal grey';
    return 'grey';
  }
  // Sıcak tonlar (kırmızı → sarı): krem, bej, karamel, pas ve kahverengi ayrı adlandırılır.
  const warm = h < 50 || h >= 330;
  if (warm && l > 0.7 && s < 0.65) return l > 0.85 ? 'cream' : 'warm beige';
  if (h >= 20 && h < 50 && s < 0.55 && l >= 0.4) return 'caramel tan';
  if (h >= 12 && h < 50 && l < 0.4) {
    if (l < 0.22) return 'dark chocolate brown';
    if (h < 25) return 'deep rust red';
    return l < 0.3 ? 'warm brown' : 'burnt orange';
  }

  const hue =
    h < 12 || h >= 345
      ? 'red'
      : h < 22
        ? 'brick red'
        : h < 40
          ? 'orange'
          : h < 52
            ? 'golden yellow'
            : h < 68
              ? 'yellow'
              : h < 90
                ? 'olive green'
                : h < 160
                  ? 'green'
                  : h < 195
                    ? 'teal'
                    : h < 250
                      ? 'blue'
                      : h < 290
                        ? 'purple'
                        : h < 330
                          ? 'magenta pink'
                          : 'crimson';
  const tone = l < 0.3 ? 'deep ' : l > 0.75 ? 'pale ' : s < 0.35 ? 'muted ' : '';
  return `${tone}${hue}`;
}

/** Birden fazla rengi "deep brick red and pale golden yellow" biçiminde birleştirir; tanınmayanlar atlanır. */
export function colorNames(hexes: Array<string | null | undefined>): string | null {
  const names = [...new Set(hexes.map((hex) => (hex ? colorName(hex) : null)).filter((name): name is string => Boolean(name)))];
  if (names.length === 0) return null;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
