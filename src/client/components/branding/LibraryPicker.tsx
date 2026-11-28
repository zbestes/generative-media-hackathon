import { useEffect, useMemo, useState } from 'react';
import { Check, CloudUpload, Palette, Sparkles, UtensilsCrossed, X, type LucideIcon } from 'lucide-react';
import type { BrandingReferenceType } from '../../../shared/branding';
import type { ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { buildLibrary } from '../../lib/library';
import { useBrandingGenerations } from '../../lib/queries';
import { Button, cn } from '../ui';

type PickerTab = 'brand' | 'menu' | 'uploads' | 'generated';

const TABS: Array<{ id: PickerTab; icon: LucideIcon }> = [
  { id: 'brand', icon: Palette },
  { id: 'menu', icon: UtensilsCrossed },
  { id: 'uploads', icon: CloudUpload },
  { id: 'generated', icon: Sparkles },
];

export interface PickedReference {
  type: Exclude<BrandingReferenceType, 'restaurant_logo'>;
  id: string;
  url: string | null;
  name: string;
}

interface PickerItem extends PickedReference {
  key: string;
  sublabel: string | null;
}

interface Props {
  project: ProjectDetailDTO;
  /** Hangi gruba ekleniyor (başlıkta gösterilir) */
  title: string;
  /** Zaten eklenmiş referanslar (`${type}:${id}`) */
  existingKeys: ReadonlySet<string>;
  /** Toplam referans sınırına kalan yer */
  remaining: number;
  onAdd: (items: PickedReference[]) => void;
  onClose: () => void;
}

/**
 * Projenin görsel kütüphanesinden referans seçme penceresi: önceki marka tasarımları (en yeniler önce),
 * menü fotoğrafları, yüklemeler ve ürün/kampanya üretimleri. Yalnızca görseller listelenir.
 */
export function LibraryPicker({ project, title, existingKeys, remaining, onAdd, onClose }: Props) {
  const { t } = useI18n();
  const { data: brandGenerations = [] } = useBrandingGenerations(project.id);
  const [selected, setSelected] = useState<PickerItem[]>([]);

  const tabs = useMemo(() => {
    const library = buildLibrary(project, (kind) =>
      kind === 'campaign_video' ? t('generation.kindVideo') : kind === 'campaign_image' ? t('campaigns.images') : t('products.generated'),
    );
    const images = (items: typeof library.menu): PickerItem[] =>
      items
        .filter((item) => item.kind === 'image' && item.url)
        .map((item) => ({
          key: item.key,
          type: item.ref.type,
          id: item.ref.id,
          url: item.url,
          name: item.label,
          sublabel: item.sublabel,
        }));
    const brand: PickerItem[] = brandGenerations
      .filter((g) => g.status === 'completed' && g.mediaUrl && (g.mimeType ?? 'image/').startsWith('image/'))
      .map((g) => ({
        key: `generation:${g.id}`,
        type: 'generation',
        id: g.id,
        url: g.mediaUrl,
        name: g.kind === 'brand_mockup' ? t('branding.library.mockup') : t('branding.library.concept'),
        sublabel: new Date(g.createdAt).toLocaleDateString(),
      }));
    return { brand, menu: images(library.menu), uploads: images(library.uploads), generated: images(library.generated) };
  }, [brandGenerations, project, t]);

  const [tab, setTab] = useState<PickerTab>(() => (tabs.brand.length ? 'brand' : 'menu'));
  const items = tabs[tab];
  const selectedKeys = new Set(selected.map((item) => item.key));
  const full = selected.length >= remaining;

  const toggle = (item: PickerItem) =>
    setSelected((prev) => (prev.some((p) => p.key === item.key) ? prev.filter((p) => p.key !== item.key) : full ? prev : [...prev, item]));

  // Gövdeli yazım: Escape ile kapanır.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label={t('common.cancel')} className="absolute inset-0 bg-ink/50" onClick={onClose} />
      <div className="relative flex h-[85vh] w-full max-w-3xl flex-col rounded-t-lg bg-white shadow-2xl sm:h-[80vh] sm:rounded-lg">
        <div className="flex items-start gap-3 border-b border-line p-4 sm:px-5">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-medium tracking-[-0.02em]">{title}</h2>
            <p className="text-sm text-ink-muted">{t('branding.library.body', { count: Math.max(0, remaining - selected.length) })}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('common.cancel')}
            className="grid size-8 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ink/5"
          >
            <X className="size-4" />
          </button>
        </div>

        <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-line px-3 sm:px-4">
          {TABS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                'flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition',
                tab === id ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink',
              )}
            >
              <Icon className="size-4" />
              {t(`branding.library.tabs.${id}`)}
              <span className="font-mono text-[10px] text-ink-muted">{tabs[id].length}</span>
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {items.length === 0 ? (
            <p className="py-16 text-center text-sm text-ink-muted">{t(`branding.library.empty.${tab}`)}</p>
          ) : (
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {items.map((item) => {
                const added = existingKeys.has(item.key);
                const active = selectedKeys.has(item.key);
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      disabled={added || (full && !active)}
                      aria-pressed={active}
                      onClick={() => toggle(item)}
                      className={cn(
                        'group relative flex w-full flex-col gap-1.5 text-left disabled:cursor-not-allowed',
                        added && 'opacity-50',
                      )}
                    >
                      <span
                        className={cn(
                          'block aspect-square w-full overflow-hidden rounded-sm bg-surface transition',
                          active ? 'ring-2 ring-brand' : 'ring-1 ring-ink/8 group-enabled:group-hover:ring-ink/25',
                        )}
                      >
                        <img src={item.url ?? ''} alt="" loading="lazy" className="size-full object-cover" />
                      </span>
                      {(active || added) && (
                        <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-brand text-ink">
                          <Check className="size-3.5" />
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-medium">{item.name}</span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {added ? t('branding.library.added') : item.sublabel}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line p-3 sm:px-5">
          <Button variant="ghost" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={selected.length === 0}
            onClick={() => {
              onAdd(selected.map(({ type, id, url, name }) => ({ type, id, url, name })));
              onClose();
            }}
          >
            {t('branding.library.add', { count: selected.length })}
          </Button>
        </div>
      </div>
    </div>
  );
}
