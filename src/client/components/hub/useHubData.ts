import { useCallback, useMemo } from 'react';
import { isGenerationPending, type GenerationDTO, type GenerationKind, type ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { allGenerations, buildLibrary, type LibraryItem } from '../../lib/library';
import { useBrandingGenerations, useSocialGenerations } from '../../lib/queries';

/** İçerik merkezindeki öğe: kütüphane öğesi + üretimse prompt'u. */
export interface HubItem extends LibraryItem {
  prompt: string | null;
}

export type HubTab = 'all' | 'generated' | 'uploads' | 'menu';

export interface HubData {
  lists: Record<HubTab, HubItem[]>;
  /** Kuyrukta / çalışan üretimler (en yeniden eskiye) */
  pending: GenerationDTO[];
  kindLabel: (kind: GenerationKind) => string;
}

const newestFirst = (a: { createdAt: string }, b: { createdAt: string }) => b.createdAt.localeCompare(a.createdAt);

/** Üretim türünün okunur adı (ör. "Sosyal medya videosu"). */
export function useKindLabel() {
  const { t } = useI18n();
  return useCallback((kind: GenerationKind) => t(`hub.kinds.${kind}`), [t]);
}

/**
 * Projenin bütün içeriği tek listede: menü fotoğrafları, yüklemeler ve tüm üretimler
 * (ürün/kampanya üretimleri proje detayından, sosyal medya ve marka üretimleri kendi sorgularından).
 */
export function useHubData(project: ProjectDetailDTO): HubData {
  const kindLabel = useKindLabel();
  const social = useSocialGenerations(project.id);
  const branding = useBrandingGenerations(project.id);

  return useMemo(() => {
    const extra = [...(social.data ?? []), ...(branding.data ?? [])];
    const generations = allGenerations(project, extra);
    const prompts = new Map(generations.map((g) => [g.id, g.prompt]));
    const library = buildLibrary(project, kindLabel, extra);

    const withPrompt = (item: LibraryItem): HubItem => ({
      ...item,
      prompt: item.ref.type === 'generation' ? (prompts.get(item.ref.id) ?? null) : null,
    });
    const generated = library.generated.map(withPrompt);
    const uploads = library.uploads.map(withPrompt);
    const menu = library.menu.map(withPrompt);

    return {
      lists: {
        // "Tümü"nde görseli olmayan menü ürünleri gösterilmez; onlar yalnızca Menü sekmesinde.
        all: [...generated, ...uploads, ...menu.filter((item) => item.url)].sort(newestFirst),
        generated,
        uploads,
        menu,
      },
      pending: generations.filter((g) => isGenerationPending(g.status)).sort(newestFirst),
      kindLabel,
    };
  }, [branding.data, kindLabel, project, social.data]);
}
