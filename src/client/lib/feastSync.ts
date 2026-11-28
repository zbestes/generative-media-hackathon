import type { ProjectDetailDTO } from '../../shared/types';
import { api } from './api';
import { queryClient, queryKeys } from './queries';

const inflight = new Map<string, Promise<ProjectDetailDTO>>();

/**
 * Projeyi feast ile senkronlar (restoran bilgisi, menü ürünleri, kampanyalar) ve proje verisini yanıtla günceller.
 * Aynı proje için süren bir senkron varsa yenisi başlatılmaz, ona katılınır: menü sayfasına giriş (React'in
 * geliştirme modundaki çift effect'i dahil) ve art arda gönderimler tek isteğe iner.
 */
export function syncProjectWithFeast(projectId: string): Promise<ProjectDetailDTO> {
  const running = inflight.get(projectId);
  if (running) return running;
  const request = api<{ project: ProjectDetailDTO }>(`/projects/${projectId}/sync`, { method: 'POST' })
    .then(({ project }) => {
      queryClient.setQueryData(queryKeys.project(projectId), project);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects, exact: true });
      return project;
    })
    .finally(() => inflight.delete(projectId));
  inflight.set(projectId, request);
  return request;
}

/** Görsel feast'e gönderildikten sonra arka planda senkron; hatası gönderimin sonucunu değiştirmez. */
export function syncAfterPublish(projectId: string): void {
  syncProjectWithFeast(projectId).catch(() => undefined);
}
