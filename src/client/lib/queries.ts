import { QueryClient, useQuery } from '@tanstack/react-query';
import type {
  GenerationDTO,
  HealthDTO,
  ListingDTO,
  ModelOptionDTO,
  ProjectDetailDTO,
  ProjectSummaryDTO,
  DishImageDTO,
  RestaurantLogoDTO,
  UserDTO,
} from '../../shared/types';
import { isGenerationPending } from '../../shared/types';
import { ApiError, api } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status >= 400 && error.status < 500) && count < 2,
    },
  },
});

export const queryKeys = {
  health: ['health'] as const,
  models: ['models'] as const,
  me: ['me'] as const,
  listings: ['listings'] as const,
  listing: (id: string) => ['listings', id] as const,
  projects: ['projects'] as const,
  project: (id: string) => ['projects', id] as const,
  social: (id: string) => ['projects', id, 'social'] as const,
  branding: (id: string) => ['projects', id, 'branding'] as const,
};

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => api<HealthDTO>('/health'),
    staleTime: Infinity,
  });
}

/** Gelişmiş modda seçilebilecek fal modelleri (sunucudaki katalog) */
export function useModels() {
  return useQuery({
    queryKey: queryKeys.models,
    queryFn: async () => (await api<{ models: ModelOptionDTO[] }>('/models')).models,
    staleTime: Infinity,
  });
}

export function useMe() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: async () => (await api<{ user: UserDTO | null }>('/auth/me')).user,
    staleTime: 60_000,
  });
}

/** feast'e bağlı projelerin restoran logoları (ana sayfa bandı). */
export function useRestaurantLogos() {
  return useQuery({
    queryKey: ['restaurant-logos'] as const,
    queryFn: async () => (await api<{ logos: RestaurantLogoDTO[] }>('/showcase/restaurant-logos')).logos,
    staleTime: 5 * 60_000,
  });
}

/** feast menülerinden gelen ürün görselleri (ana sayfa vitrini). Görsel üretilmez, yalnızca feast'ten okunur. */
export function useDishImages() {
  return useQuery({
    queryKey: ['dish-images'] as const,
    queryFn: async () => (await api<{ dishes: DishImageDTO[] }>('/showcase/dish-images')).dishes,
    staleTime: 5 * 60_000,
  });
}

export function useListings() {
  return useQuery({
    queryKey: queryKeys.listings,
    queryFn: async () => (await api<{ listings: ListingDTO[] }>('/listings')).listings,
  });
}

export function useListing(id: string) {
  return useQuery({
    queryKey: queryKeys.listing(id),
    queryFn: async () => (await api<{ listing: ListingDTO }>(`/listings/${id}`)).listing,
  });
}

export function useProjects() {
  return useQuery({
    queryKey: queryKeys.projects,
    queryFn: async () => (await api<{ projects: ProjectSummaryDTO[] }>('/projects')).projects,
  });
}

function hasPendingGenerations(project: ProjectDetailDTO | undefined): boolean {
  if (!project) return false;
  const all = [...project.products.flatMap((p) => p.generations), ...project.campaigns.flatMap((c) => c.generations)];
  return all.some((g) => isGenerationPending(g.status));
}

/** Bekleyen üretim varken proje detayını periyodik olarak yeniler. */
export function useProject(id: string) {
  return useQuery({
    queryKey: queryKeys.project(id),
    queryFn: async () => (await api<{ project: ProjectDetailDTO }>(`/projects/${id}`)).project,
    refetchInterval: (query) => (hasPendingGenerations(query.state.data) ? 2500 : false),
  });
}

/** Projenin sosyal medya üretimleri (en yeniden eskiye); bekleyen varken periyodik yenilenir. */
export function useSocialGenerations(projectId: string) {
  return useQuery({
    queryKey: queryKeys.social(projectId),
    queryFn: async () => (await api<{ generations: GenerationDTO[] }>(`/projects/${projectId}/social`)).generations,
    refetchInterval: (query) => ((query.state.data ?? []).some((g) => isGenerationPending(g.status)) ? 2500 : false),
  });
}

/** Projenin marka tasarımları (en yeniden eskiye); bekleyen varken periyodik yenilenir. */
export function useBrandingGenerations(projectId: string) {
  return useQuery({
    queryKey: queryKeys.branding(projectId),
    queryFn: async () => (await api<{ generations: GenerationDTO[] }>(`/projects/${projectId}/branding`)).generations,
    refetchInterval: (query) => ((query.state.data ?? []).some((g) => isGenerationPending(g.status)) ? 2500 : false),
  });
}
