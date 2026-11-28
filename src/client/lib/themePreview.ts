import type { ThemeId } from '../../shared/themes';

/**
 * Temaların örnek ürün fotoğrafları (src/client/assets/themes). Dosya adı tema kimliğidir
 * (ör. dark-moody.webp); klasöre konan her .webp derleme anında eklenir.
 * Tema seçicide önizleme ve ana sayfadaki tema kartlarında örnek görsel olarak kullanılır.
 */
const modules = import.meta.glob<string>('../assets/themes/*.webp', { eager: true, query: '?url', import: 'default' });

const PREVIEWS = new Map(
  Object.entries(modules).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1, path.lastIndexOf('.')), url]),
);

/** Temanın örnek görseli; henüz eklenmemişse null (kart renk örneğiyle gösterilir). */
export function themePreview(id: ThemeId): string | null {
  return PREVIEWS.get(id) ?? null;
}
