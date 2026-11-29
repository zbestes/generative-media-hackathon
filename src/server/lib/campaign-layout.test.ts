import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { campaignLayoutSvg, composeCampaignImage, type CampaignLayoutSpec } from './campaign-layout';

const spec: CampaignLayoutSpec = {
  headline: 'Hafta sonuna özel fırsat',
  offer: '2 Adana alana ayran bizden',
  validity: 'Cmt–Paz · 28–29 Kasım',
  brand: 'Köz Ocakbaşı',
  brandColor: '#ffd84d',
};

/** SVG'deki path'lerin ve rect'lerin y koordinatları (yalnızca sayılar; regex değil, path verisi ayrıştırılır). */
function pathYs(svg: string): number[] {
  return svg
    .split('<path d="')
    .slice(1)
    .flatMap((chunk) => chunk.slice(0, chunk.indexOf('"')).split(/[A-Za-z ]+/).filter(Boolean))
    .map(Number)
    .filter((_, i) => i % 2 === 1);
}

test('every text element stays inside the centre square, so a 1:1 crop keeps it', () => {
  const svg = campaignLayoutSvg(768, 960, spec);
  const ys = pathYs(svg);
  assert.ok(ys.length > 0);
  assert.ok(Math.min(...ys) >= 96, `text starts at ${Math.min(...ys)}`);
  assert.ok(Math.max(...ys) <= 960 - 96, `text ends at ${Math.max(...ys)}`);
});

test('the offer badge uses the brand color with dark ink on a light color, and disappears without an offer', () => {
  const svg = campaignLayoutSvg(768, 960, spec);
  assert.ok(svg.includes('fill="#ffd84d"'));
  assert.ok(svg.includes('fill="#141414"'), 'dark text on a light badge');
  const plain = campaignLayoutSvg(768, 960, { ...spec, offer: null });
  assert.ok(!plain.includes('#ffd84d'));
});

test('an invalid brand color never reaches the SVG', () => {
  const svg = campaignLayoutSvg(768, 960, { ...spec, brandColor: 'red" onload="x' });
  assert.ok(!svg.includes('onload'));
  assert.ok(svg.includes('#e5262b'));
});

test('every creative comes out at exactly the feast card size, whatever size the clean image had', async () => {
  for (const [width, height] of [[960, 1200], [1200, 896], [1024, 1024], [768, 1024]]) {
    const clean = await sharp({ create: { width, height, channels: 3, background: '#7a4a2a' } }).png().toBuffer();
    const meta = await sharp(await composeCampaignImage(clean, spec)).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.deepEqual([meta.width, meta.height], [1200, 896], `${width}x${height} input`);
  }
});

test('each campaign type gets its own design', () => {
  const svgs = (['weekend', 'newDish', 'happyHour', 'lunch', 'special'] as const).map((intent) => campaignLayoutSvg(768, 960, { ...spec, intent }));
  assert.equal(new Set(svgs).size, 5, 'five different layouts');
  const [weekend, newDish, happyHour, lunch, special] = svgs;
  assert.ok(happyHour.includes('<circle') && happyHour.includes('rotate(-8'), 'happy hour puts the offer on a tilted sticker');
  assert.ok(!weekend.includes('<circle'));
  assert.ok(lunch.includes('stop-color="#ffffff"') && lunch.includes('fill="#141414"'), 'lunch uses a light scrim with dark text');
  assert.ok(newDish.includes('stroke="#ffffff"'), 'new dish uses an outlined offer');
  assert.ok(special.split('<rect').length > weekend.split('<rect').length, 'special frames its kicker with rules');
});

test('the validity line never touches the restaurant name: it moves up a line when both are long', () => {
  const long = { ...spec, validity: 'Hafta sonları · 28 Kasım – 5 Aralık', brand: 'Moda Kahvaltı Evi Karaköy Şubesi' };
  const svg = campaignLayoutSvg(768, 960, long);
  const paths = svg.split('<path d="').slice(1).map((chunk) => chunk.slice(0, chunk.indexOf('"')));
  // Son iki path: restoran adı ve geçerlilik; geçerliliğin taban çizgisi restoran adınınkinden yukarıda olmalı.
  const firstY = (d: string) => Number(d.slice(1).split(/[A-Z ]/)[1]);
  const [brand, validity] = paths.slice(-2);
  assert.ok(firstY(validity) < firstY(brand) - 10, 'validity moved above the brand line');
});

test('a kicker from the brief replaces the generic campaign type name', () => {
  const generic = campaignLayoutSvg(768, 960, { ...spec, intent: 'special' });
  const newYear = campaignLayoutSvg(768, 960, { ...spec, intent: 'special', kicker: 'Yılbaşı' });
  assert.notEqual(generic, newYear);
  assert.equal(campaignLayoutSvg(768, 960, { ...spec, intent: 'special', kicker: '  ' }), generic, 'an empty kicker falls back to the type name');
});

test('the feast landscape size 1200x896 keeps every element inside the frame', () => {
  for (const intent of ['weekend', 'newDish', 'happyHour', 'lunch', 'special'] as const) {
    const svg = campaignLayoutSvg(1200, 896, { ...spec, intent, brand: 'Moda Kahvaltı Evi', validity: 'Hafta sonları · 28 Kasım – 5 Aralık' });
    const ys = pathYs(svg);
    assert.ok(Math.min(...ys) >= 0 && Math.max(...ys) <= 896, `${intent}: text outside the frame`);
  }
});

/** Path verisindeki x koordinatları (pathYs'in eşi). */
function pathXs(svg: string): number[] {
  return svg
    .split('<path d="')
    .slice(1)
    .flatMap((chunk) => chunk.slice(0, chunk.indexOf('"')).split(/[A-Za-z ]+/).filter(Boolean))
    .map(Number)
    .filter((_, i) => i % 2 === 0);
}

test('on the 1200x896 card every text stays inside the centre square, so a square crop (feast dashboard) cuts nothing', () => {
  for (const intent of ['weekend', 'newDish', 'happyHour', 'lunch', 'special'] as const) {
    const svg = campaignLayoutSvg(1200, 896, { ...spec, intent, offer: '2 kişilik kahvaltıya çay bizden', validity: 'Hafta sonları · 28 Kasım – 5 Aralık' });
    const xs = pathXs(svg);
    assert.ok(Math.min(...xs) >= 152 && Math.max(...xs) <= 1048, `${intent}: text from ${Math.min(...xs).toFixed(0)} to ${Math.max(...xs).toFixed(0)}`);
  }
});
