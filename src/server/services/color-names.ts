/**
 * Hex renge en yakın İngilizce renk adı. Görsel modelleri "deep red (#7A1F1F)" gibi adlandırılmış rengi
 * yalnız hex kodundan çok daha iyi takip ediyor; prompt'a ikisi birlikte yazılır.
 */
const NAMED_COLORS: Array<[string, string]> = [
  ['black', '#000000'],
  ['charcoal', '#36454F'],
  ['dark gray', '#555555'],
  ['gray', '#808080'],
  ['light gray', '#D3D3D3'],
  ['white', '#FFFFFF'],
  ['off-white', '#F8F5EE'],
  ['cream', '#F2E6D0'],
  ['beige', '#E3D1AE'],
  ['sand', '#C2B280'],
  ['kraft brown', '#B08D57'],
  ['brown', '#7B4B2A'],
  ['dark brown', '#4A2C1A'],
  ['terracotta', '#C65D3B'],
  ['rust', '#B7410E'],
  ['burnt orange', '#CC5500'],
  ['orange', '#FF8C00'],
  ['peach', '#FFC8A2'],
  ['coral', '#FF7F50'],
  ['salmon pink', '#FA8072'],
  ['bright red', '#FF3434'],
  ['red', '#D32020'],
  ['crimson', '#B0122C'],
  ['deep red', '#7F1A1A'],
  ['burgundy', '#5E1A2E'],
  ['pink', '#F4A6C0'],
  ['hot pink', '#E0457B'],
  ['magenta', '#C2185B'],
  ['plum', '#6E2C5E'],
  ['purple', '#6A3FA0'],
  ['lavender', '#C8B6E2'],
  ['navy blue', '#1F2A55'],
  ['royal blue', '#2747A8'],
  ['blue', '#2F6FDB'],
  ['sky blue', '#87CEEB'],
  ['teal', '#127C7C'],
  ['turquoise', '#30C5C0'],
  ['mint green', '#A8E6CF'],
  ['sage green', '#9CAF88'],
  ['olive green', '#6B7A2A'],
  ['forest green', '#2E5A3A'],
  ['dark green', '#1B3324'],
  ['green', '#3A9A4A'],
  ['lime green', '#9ACD32'],
  ['mustard yellow', '#D4A017'],
  ['gold', '#C9A227'],
  ['yellow', '#F5D000'],
  ['butter yellow', '#FBE7A1'],
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

/** Algısal ağırlıklı RGB uzaklığı ("redmean"); bu ölçek için yeterince iyi. */
function distance(a: [number, number, number], b: [number, number, number]): number {
  const rMean = (a[0] + b[0]) / 2;
  const [dr, dg, db] = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

export function colorName(hex: string): string {
  const target = rgb(hex);
  let best = NAMED_COLORS[0];
  let bestDistance = Infinity;
  for (const entry of NAMED_COLORS) {
    const d = distance(target, rgb(entry[1]));
    if (d < bestDistance) {
      best = entry;
      bestDistance = d;
    }
  }
  return best[0];
}

/** "deep red (#7A1F1F)" */
export const namedColor = (hex: string) => `${colorName(hex)} (${hex.toUpperCase()})`;
