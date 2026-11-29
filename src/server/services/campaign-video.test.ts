import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generationRequestSchema, socialBriefSchema, type GenerationRequest } from '../../shared/schemas';
import { campaignVideoBrief } from './campaign-video';

const request = generationRequestSchema.parse({ mode: 'normal', themeId: 'rustic-wood', note: 'yanında közlenmiş biber olsun', references: [{ type: 'product', id: 'p1' }, { type: 'asset', id: 'a1' }] }) as Extract<GenerationRequest, { mode: 'normal' }>;
const campaign = { title: 'Hafta sonuna özel fırsat', description: 'Cumartesi ve pazar', intent: 'weekend' as const, offer: '2 Adana alana ayran bizden' };

test('a campaign becomes a valid social video brief: title on screen, offer as highlight, notes as extra, dishes as products', () => {
  const brief = campaignVideoBrief(campaign, request, { durationSec: 10, withAudio: true });
  assert.ok(socialBriefSchema.safeParse(brief).success, 'the brief passes the social media schema');
  assert.equal(brief.format, 'instagram_reels');
  assert.equal(brief.headline, 'Hafta sonuna özel fırsat');
  assert.equal(brief.highlight, '2 Adana alana ayran bizden');
  assert.equal(brief.extra, 'Cumartesi ve pazar. yanında közlenmiş biber olsun');
  assert.deepEqual(brief.references, [{ role: 'product', type: 'product', id: 'p1' }]);
  assert.equal(brief.video?.durationSec, 10);
});

test('the campaign type picks the social video goal, style, music and edit', () => {
  const pick = (intent: 'weekend' | 'newDish' | 'happyHour' | 'lunch' | 'special' | null) => {
    const brief = campaignVideoBrief({ ...campaign, intent }, request);
    return [brief.goal, brief.style, brief.video?.music, brief.video?.edit, brief.occasion];
  };
  assert.deepEqual(pick('newDish'), ['new_product', 'cinematic', 'cinematic', 'first_bite', undefined]);
  assert.deepEqual(pick('happyHour'), ['restaurant_promo', 'pop', 'electronic', 'fast_cuts', undefined]);
  assert.deepEqual(pick('special'), ['special_day', 'premium', 'festive', 'auto', 'other']);
  assert.equal(new Set(['weekend', 'newDish', 'happyHour', 'lunch', 'special', null].map((intent) => JSON.stringify(pick(intent as never)))).size, 6);
});

test('a silent campaign video asks for no music', () => {
  assert.equal(campaignVideoBrief(campaign, request, { durationSec: 5, withAudio: false }).video?.music, 'none');
});
