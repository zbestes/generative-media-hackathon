import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createFalClient } from '@fal-ai/client';
import type { IntegrationMode } from '../../../shared/types';

export type QueueState = 'IN_QUEUE' | 'IN_PROGRESS' | 'COMPLETED';

/**
 * Medya üretim sağlayıcısı. Gerçek implementasyon fal kuyruk API'sini kullanır
 * (submit → status → result); böylece uzun süren video üretimleri sunucu yeniden
 * başlasa bile request id üzerinden takip edilebilir.
 */
export interface MediaProvider {
  readonly mode: IntegrationMode;
  /** Lokal bir dosyayı fal storage'a yükleyip URL döner (image-to-image için) */
  uploadFile(absPath: string, mimeType: string): Promise<string>;
  submit(endpointId: string, input: Record<string, unknown>): Promise<string>;
  status(endpointId: string, requestId: string): Promise<QueueState>;
  result(endpointId: string, requestId: string): Promise<unknown>;
  /** Kısa süren modeller (ör. vision) için: gönder ve sonucu bekle. */
  run(endpointId: string, input: Record<string, unknown>): Promise<unknown>;
}

/**
 * fal anahtarı reddetti mi (geçersiz / silinmiş anahtar)? Kalıcıdır; kullanıcının anahtarını düzeltmesi gerekir.
 */
export function isProviderAuthError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return status === 401 || status === 403;
}

/**
 * Sağlayıcı hatası kalıcı mı (isteği tekrarlamak sonucu değiştirmez)?
 * fal istemcisinin ApiError'ı HTTP `status` taşır: 4xx (408 ve 429 hariç) kalıcıdır,
 * ağ hataları ve 5xx geçicidir. Mesaj metnine bakılmaz.
 */
export function isPermanentProviderError(err: unknown): boolean {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export class FalMediaProvider implements MediaProvider {
  readonly mode = 'live' as const;
  private readonly client: ReturnType<typeof createFalClient>;

  constructor(credentials: string) {
    this.client = createFalClient({ credentials });
  }

  async uploadFile(absPath: string, mimeType: string): Promise<string> {
    const buffer = await readFile(absPath);
    return this.client.storage.upload(new Blob([buffer], { type: mimeType }));
  }

  async submit(endpointId: string, input: Record<string, unknown>): Promise<string> {
    const queued = await this.client.queue.submit(endpointId, { input });
    return queued.request_id;
  }

  async status(endpointId: string, requestId: string): Promise<QueueState> {
    const status = await this.client.queue.status(endpointId, { requestId });
    return status.status;
  }

  async result(endpointId: string, requestId: string): Promise<unknown> {
    const result = await this.client.queue.result(endpointId, { requestId });
    return result.data;
  }

  async run(endpointId: string, input: Record<string, unknown>): Promise<unknown> {
    const result = await this.client.subscribe(endpointId, { input });
    return result.data;
  }
}

/** FAL_API_MODE=mock iken kullanılır: ~3 sn sonra "tamamlanır", çıktıyı worker yer tutucu SVG olarak yazar. */
class MockMediaProvider implements MediaProvider {
  readonly mode = 'mock' as const;
  private readonly submittedAt = new Map<string, number>();

  async uploadFile(absPath: string): Promise<string> {
    return `file://${absPath}`;
  }

  async submit(): Promise<string> {
    const id = `mock-${randomUUID()}`;
    this.submittedAt.set(id, Date.now());
    return id;
  }

  async status(_endpointId: string, requestId: string): Promise<QueueState> {
    const at = this.submittedAt.get(requestId);
    if (at === undefined || Date.now() - at > 3000) return 'COMPLETED';
    return Date.now() - at > 1000 ? 'IN_PROGRESS' : 'IN_QUEUE';
  }

  async result(_endpointId: string, requestId: string): Promise<unknown> {
    this.submittedAt.delete(requestId);
    return { mock: true };
  }

  async run(): Promise<unknown> {
    return { mock: true };
  }
}

/** Tek mock örneği: gönderim zamanlarını tuttuğu için tüm kullanıcılar aynı örneği paylaşır. */
export const mockMediaProvider: MediaProvider = new MockMediaProvider();

/** fal model çıktılarından medya URL'ini bulur (images[], image, video, audio...). */
export function extractMediaUrl(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null;
  const record = data as Record<string, unknown>;
  const urlOf = (value: unknown): string | null =>
    value && typeof value === 'object' && typeof (value as { url?: unknown }).url === 'string'
      ? (value as { url: string }).url
      : null;

  if (Array.isArray(record.images) && record.images.length > 0) return urlOf(record.images[0]);
  return urlOf(record.video) ?? urlOf(record.image) ?? urlOf(record.output) ?? urlOf(record.audio);
}
