import { useCallback, useState } from 'react';
import type { ProductDTO } from '../../shared/types';
import { ApiError, api } from './api';
import { syncAfterPublish } from './feastSync';
import { queryClient, queryKeys } from './queries';

/** feast'e gönderilecek bir ürün görseli. */
export interface PublishItem {
  productId: string;
  /** Gönderilecek üretim */
  generationId: string;
  /** Ürünün sunucudaki seçili üretimi; farklıysa önce seçim eşitlenir (publish seçili görseli gönderir). */
  selectedGenerationId: string | null;
}

export interface PublishProgress {
  done: number;
  total: number;
  /** feast yazma sınırına takıldı, kısa bekleme yapılıyor */
  waiting: boolean;
}

export interface PublishResult {
  sent: number;
  failed: number;
  firstError: unknown;
}

// feast: dakikada 30 yazma, her görsel 2 yazma (upload bileti + bağlama). Sınıra takılınca bekleyip tekrar dene.
const RATE_LIMIT_WAIT_MS = 15_000;
const MAX_RATE_LIMIT_RETRIES = 4;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Seçili, hazır ama feast'e gönderilmemiş ürün görselleri ("değişiklikler"). */
export function pendingFeastChanges(products: ProductDTO[]): PublishItem[] {
  return products.flatMap((product) => {
    const selected = product.generations.find((g) => g.id === product.selectedGenerationId);
    const ready = selected?.status === 'completed' && Boolean(selected.mimeType?.startsWith('image/'));
    if (!selected || !ready || product.publishedGenerationId === selected.id) return [];
    return [{ productId: product.id, generationId: selected.id, selectedGenerationId: product.selectedGenerationId }];
  });
}

/**
 * Ürün görsellerini feast'e sırayla gönderir. Paralel gönderim feast'in yazma sınırını hemen doldurur;
 * sıralı gönderimde her başarılı ürün anında yansır (proje verisi yenilenir).
 */
export function usePublishQueue(projectId: string) {
  const [progress, setProgress] = useState<PublishProgress | null>(null);
  const [errors, setErrors] = useState<Record<string, unknown>>({});
  const [result, setResult] = useState<PublishResult | null>(null);

  const run = useCallback(
    async (items: PublishItem[]): Promise<PublishResult> => {
      const failures: Record<string, unknown> = {};
      let sent = 0;
      setErrors({});
      setResult(null);
      setProgress({ done: 0, total: items.length, waiting: false });

      for (const [index, item] of items.entries()) {
        const base = `/projects/${projectId}/products/${item.productId}`;
        for (let attempt = 0; ; attempt += 1) {
          try {
            if (item.selectedGenerationId !== item.generationId) {
              await api(`${base}/select`, { method: 'POST', body: { generationId: item.generationId } });
            }
            await api(`${base}/publish`, { method: 'POST' });
            sent += 1;
            break;
          } catch (err) {
            if (err instanceof ApiError && err.code === 'FEAST_RATE_LIMITED' && attempt < MAX_RATE_LIMIT_RETRIES) {
              setProgress({ done: index, total: items.length, waiting: true });
              await sleep(RATE_LIMIT_WAIT_MS);
              setProgress({ done: index, total: items.length, waiting: false });
              continue;
            }
            failures[item.productId] = err;
            setErrors({ ...failures });
            break;
          }
        }
        setProgress({ done: index + 1, total: items.length, waiting: false });
        // Kartlar "Feast'te yayında" durumuna tek tek geçsin.
        void queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      }

      await queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
      // En az bir görsel gittiyse kuyruk bitince feast'teki güncel menüyle bir kez eşitle.
      if (sent > 0) syncAfterPublish(projectId);
      const failedIds = Object.keys(failures);
      const summary: PublishResult = { sent, failed: failedIds.length, firstError: failedIds.length ? failures[failedIds[0]] : null };
      setProgress(null);
      setResult(summary);
      return summary;
    },
    [projectId],
  );

  // Sabit referans: bileşenlerde effect bağımlılığı olarak kullanılıyor.
  const clearResult = useCallback(() => setResult(null), []);

  return { run, progress, errors, result, clearResult, running: progress !== null };
}
