import { env } from '../../config/env';
import { HttpFeastClient } from './http';
import { MockFeastClient } from './mock';
import type { FeastClient } from './types';

export type { FeastClient, FeastMediaPayload, FeastCampaignInput } from './types';

export function createFeastClient(apiKey: string): FeastClient {
  if (env.FEAST_API_MODE === 'live' && env.FEAST_API_BASE_URL) {
    return new HttpFeastClient(apiKey, env.FEAST_API_BASE_URL);
  }
  return new MockFeastClient(apiKey);
}
