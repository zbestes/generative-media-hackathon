import type { DragEvent } from 'react';
import type { AssetKind, MediaRef } from '../../shared/schemas';
import type { AssetDTO, GenerationDTO, GenerationKind, ProjectDetailDTO } from '../../shared/types';

/**
 * İçerik panelindeki her öğe (menü ürünü, yükleme, üretim) tek bir şekle indirgenir;
 * sürükle-bırak ve "editöre ekle" akışları yalnızca bu tipi bilir.
 */
export type LibrarySource = 'product' | 'upload' | 'generated';

export interface LibraryItem {
  /** `${ref.type}:${ref.id}` — tekrar eklemeyi önlemek için */
  key: string;
  ref: MediaRef;
  source: LibrarySource;
  /** null → görseli olmayan menü ürünü (yalnızca metin olarak kullanılır) */
  kind: AssetKind | null;
  label: string;
  sublabel: string | null;
  url: string | null;
  mimeType: string | null;
  createdAt: string;
}

export function kindFromMime(mime: string | null | undefined): AssetKind | null {
  if (!mime) return null;
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('image/')) return 'image';
  return null;
}

/**
 * Izgaralarda orijinal yerine sunucudaki küçük WebP önizleme (/thumbs). Büyük orijinaller her hover'da
 * yeniden çözüldüğü için takılma yapar. Uzak URL'ler, SVG, video ve ses olduğu gibi kalır.
 */
export function thumbUrl(url: string | null): string | null {
  if (!url || !url.startsWith('/media/') || !/\.(png|jpe?g|webp|gif)$/i.test(url)) return url;
  return `/thumbs/${url.slice('/media/'.length)}`;
}

const keyOf = (ref: MediaRef) => `${ref.type}:${ref.id}`;

export function assetToItem(asset: AssetDTO): LibraryItem {
  const ref: MediaRef = { type: 'asset', id: asset.id };
  return {
    key: keyOf(ref),
    ref,
    source: 'upload',
    kind: asset.kind,
    label: asset.name,
    sublabel: null,
    url: asset.mediaUrl,
    mimeType: asset.mimeType,
    createdAt: asset.createdAt,
  };
}

export interface Library {
  menu: LibraryItem[];
  uploads: LibraryItem[];
  generated: LibraryItem[];
}

/** Projenin tüm üretimleri: ürün ve kampanya üretimleri + ayrı uçlardan gelenler (sosyal medya, marka). */
export function allGenerations(project: ProjectDetailDTO, extra: GenerationDTO[] = []): GenerationDTO[] {
  return [...project.products.flatMap((p) => p.generations), ...project.campaigns.flatMap((c) => c.generations), ...extra];
}

/**
 * @param extraGenerations ürüne/kampanyaya bağlı olmayan üretimler (sosyal medya, marka kimliği);
 *   bunlar proje detayında gelmez, kendi sorgularından verilir.
 */
export function buildLibrary(
  project: ProjectDetailDTO,
  kindLabel: (kind: GenerationKind) => string,
  extraGenerations: GenerationDTO[] = [],
): Library {
  const menu: LibraryItem[] = project.products.map((product) => {
    const ref: MediaRef = { type: 'product', id: product.id };
    const selected = product.generations.find((g) => g.id === product.selectedGenerationId && g.status === 'completed');
    const url = product.sourceImageUrl ?? product.feastImageUrl ?? selected?.mediaUrl ?? null;
    const mimeType = url && url === selected?.mediaUrl ? selected.mimeType : url ? 'image/*' : null;
    return {
      key: keyOf(ref),
      ref,
      source: 'product',
      kind: url ? 'image' : null,
      label: product.name,
      sublabel: product.category,
      url,
      mimeType,
      createdAt: project.createdAt,
    };
  });

  const uploads = project.assets.map(assetToItem);

  const productNames = new Map(project.products.map((p) => [p.id, p.name]));
  const campaignTitles = new Map(project.campaigns.map((c) => [c.id, c.title]));
  const generated: LibraryItem[] = allGenerations(project, extraGenerations)
    .filter((g) => g.status === 'completed' && g.mediaUrl)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((g) => {
      const ref: MediaRef = { type: 'generation', id: g.id };
      return {
        key: keyOf(ref),
        ref,
        source: 'generated',
        kind: kindFromMime(g.mimeType) ?? 'image',
        label: (g.productId && productNames.get(g.productId)) || (g.campaignId && campaignTitles.get(g.campaignId)) || kindLabel(g.kind),
        sublabel: kindLabel(g.kind),
        url: g.mediaUrl,
        mimeType: g.mimeType,
        createdAt: g.createdAt,
      };
    });

  return { menu, uploads, generated };
}

// ---------------------------------------------------------------------------
// HTML5 sürükle-bırak yardımcıları
// ---------------------------------------------------------------------------

export const DRAG_MIME = 'application/x-feast-lens-item';

export function writeDragItem(e: DragEvent, item: LibraryItem): void {
  e.dataTransfer.setData(DRAG_MIME, JSON.stringify(item));
  // Sıradan metin alanlarına bırakılırsa öğenin adı yazılsın.
  e.dataTransfer.setData('text/plain', item.label);
  e.dataTransfer.effectAllowed = 'copy';
}

export function readDragItem(e: DragEvent): LibraryItem | null {
  const raw = e.dataTransfer.getData(DRAG_MIME);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LibraryItem;
  } catch {
    return null;
  }
}

export const hasDragItem = (e: DragEvent) => e.dataTransfer.types.includes(DRAG_MIME);
export const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');

/** Sihirbaz alanlarına bırakılabilen görsel referans (menü ürünü, yükleme ya da üretim). */
export interface DroppedImage {
  type: LibraryItem['ref']['type'];
  id: string;
  url: string | null;
  name: string;
}

/**
 * İçerik merkezinden sürüklenen öğeyi sihirbaz referansına çevirir. Yalnızca görseller kabul edilir: fotoğrafı olmayan
 * menü ürünü, video ve ses null döner (sihirbaz alanları görsel bekler).
 */
export function droppedImage(item: LibraryItem): DroppedImage | null {
  if (item.kind !== 'image' || !item.url) return null;
  return { type: item.ref.type, id: item.ref.id, url: item.url, name: item.label };
}
