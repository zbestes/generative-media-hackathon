/**
 * Ürün başına fal maliyet tahmini (canlı çağrı yok; belgelenmiş fiyatlar, src/server/evals/cost.ts).
 * npm run eval sonunda basılır.
 */
for (const name of Object.keys(process.env)) if (name.startsWith('FAL_MODEL_')) process.env[name] = '';
process.env.FAL_API_MODE = 'mock';

const { costTable } = await import('../src/server/evals/cost');

const usd = (value: number) => `$${value.toFixed(3)}`;
const five = costTable({ durationSec: 5 });
const ten = new Map(costTable({ durationSec: 10 }).map((row) => [row.id, row]));
console.log('\nEstimated fal cost per run (default models, documented prices, 2026-11-28)\n');
console.log(`${'product'.padEnd(22)}${'5 s (low-high)'.padEnd(20)}${'10 s (low-high)'.padEnd(20)}`);
for (const row of five) {
  const long = ten.get(row.id)!;
  const range = (r: { low: number; high: number }) => (r.low === r.high ? usd(r.low) : `${usd(r.low)}-${usd(r.high)}`);
  console.log(`${row.id.padEnd(22)}${range(row).padEnd(20)}${(long.high !== row.high ? range(long) : '').padEnd(20)}`);
}
console.log('\nGPT Image ranges: token counts for 2.6 are not documented; high = fal historical average per call.');
