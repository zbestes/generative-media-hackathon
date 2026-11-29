import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generationRequestSchema } from '../../../shared/schemas';
import { initialWizardState, wizardRequest } from './state';

test('restaurant images dropped from the content hub keep their generation type in the request', () => {
  const parsed = generationRequestSchema.safeParse(wizardRequest({
    ...initialWizardState,
    venue: [
      { assetId: 'a1', url: '/media/assets/p/a1.webp', name: 'salon.webp' },
      { assetId: 'g1', type: 'generation', url: '/media/generated/p/g1.webp', name: 'Sahne' },
    ],
    logo: { assetId: 'g2', type: 'generation', url: '/media/generated/p/g2.png', name: 'Logo' },
  }));
  // Sunucu şeması isteği kabul eder ve tür bilgisi korunur.
  assert.equal(parsed.success, true);
  const request = parsed.data!;
  assert.equal(request.mode, 'normal');
  if (request.mode !== 'normal') return;
  assert.deepEqual(request.venueImages, [
    { type: 'asset', id: 'a1' },
    { type: 'generation', id: 'g1' },
  ]);
  assert.deepEqual(request.logo, { type: 'generation', id: 'g2' });
});
