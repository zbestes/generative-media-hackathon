import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus, Palette, Stamp, Store, UtensilsCrossed, X, type LucideIcon } from 'lucide-react';
import { SOCIAL_REFERENCE_ROLES, type SocialReferenceRole } from '../../../shared/social';
import type { AssetDTO, ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { droppedImage } from '../../lib/library';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { Plate } from '../Plate';
import { useDropZone } from '../library/useDropZone';
import { Button, ErrorText, cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';
import { productPhoto } from '../wizard/state';
import { MAX_SOCIAL_REFERENCES, type SocialReferenceItem } from './socialState';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

const ROLE_ICONS: Record<SocialReferenceRole, LucideIcon> = {
  product: UtensilsCrossed,
  logo: Stamp,
  venue: Store,
  brand: Palette,
};

interface Props {
  projectId: string;
  products: ProductDTO[];
  references: SocialReferenceItem[];
  onChange: (references: SocialReferenceItem[]) => void;
}

/** Adım 4 (isteğe bağlı): rollerine göre referans görseller — ürün, logo, mekân, marka tasarımı. */
export function ReferencesStep({ projectId, products, references, onChange }: Props) {
  const { t } = useI18n();
  const remaining = MAX_SOCIAL_REFERENCES - references.length;

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={t('social.references.title')}
        body={t('social.references.body')}
        aside={
          <p className="font-mono text-xs text-ink-muted uppercase">
            {t('social.references.optional')} · {t('social.references.count', { count: references.length, max: MAX_SOCIAL_REFERENCES })}
          </p>
        }
      />
      <div className="grid max-w-5xl gap-3 md:grid-cols-2">
        {SOCIAL_REFERENCE_ROLES.map((role) => (
          <RoleGroup
            key={role}
            role={role}
            projectId={projectId}
            products={role === 'product' ? products : []}
            items={references.filter((ref) => ref.role === role)}
            remaining={remaining}
            onAdd={(added) => onChange([...references, ...added].slice(0, MAX_SOCIAL_REFERENCES))}
            onRemove={(item) => onChange(references.filter((ref) => !(ref.role === item.role && ref.type === item.type && ref.id === item.id)))}
          />
        ))}
      </div>
    </div>
  );
}

interface RoleGroupProps {
  role: SocialReferenceRole;
  projectId: string;
  /** Yalnızca ürün grubunda: fotoğraflı menü yemekleri tek tıkla eklenebilir */
  products: ProductDTO[];
  items: SocialReferenceItem[];
  remaining: number;
  onAdd: (items: SocialReferenceItem[]) => void;
  onRemove: (item: SocialReferenceItem) => void;
}

function RoleGroup({ role, projectId, products, items, remaining, onAdd, onRemove }: RoleGroupProps) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const Icon = ROLE_ICONS[role];
  const full = remaining <= 0;

  // Yüklenen dosyalar projenin içerik kütüphanesine de eklenir (menü/kampanya sayfasındaki panelde görünür).
  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const form = new FormData();
      for (const file of files) form.append('files', file);
      return (await api<{ assets: AssetDTO[] }>(`/projects/${projectId}/assets`, { method: 'POST', body: form })).assets;
    },
    onSuccess: (assets) => {
      onAdd(assets.map((asset) => ({ role, type: 'asset' as const, id: asset.id, url: asset.mediaUrl, name: asset.name })));
      return queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
    },
  });

  const send = (list: FileList | File[]) => {
    const files = Array.from(list).filter((file) => ACCEPTED.includes(file.type)).slice(0, Math.max(0, remaining));
    if (files.length) upload.mutate(files);
  };

  // Gruba masaüstünden dosya ya da İçerik merkezinden görsel (yükleme, menü fotoğrafı, üretim) bırakılabilir.
  const isAdded = (type: SocialReferenceItem['type'], id: string) => items.some((item) => item.type === type && item.id === id);
  const { isOver: over, handlers } = useDropZone({
    disabled: full,
    onFiles: (files) => send(files),
    onItem: (item) => {
      const image = droppedImage(item);
      if (image && !isAdded(image.type, image.id)) onAdd([{ role, type: image.type, id: image.id, url: image.url, name: image.name }]);
    },
  });

  const menuDishes = products
    .map((product) => ({ product, photo: productPhoto(product) }))
    .filter((entry): entry is { product: ProductDTO; photo: NonNullable<ReturnType<typeof productPhoto>> } => entry.photo !== null);
  const isPicked = (id: string) => items.some((item) => item.type === 'product' && item.id === id);

  return (
    <section
      {...handlers}
      className={cn('flex flex-col gap-4 rounded-lg p-4 transition', over ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface')}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-ink-muted">
          <Icon className="size-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-medium tracking-[-0.01em]">{t(`social.references.roles.${role}.title`)}</h2>
          <p className="text-sm text-ink-muted">{over ? t('social.references.drop') : t(`social.references.roles.${role}.body`)}</p>
        </div>
      </div>

      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={`${item.type}-${item.id}`} className="relative">
              <img src={item.url ?? ''} alt={item.name} className="size-20 rounded-sm bg-white object-cover ring-1 ring-ink/8" />
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={t('social.references.remove', { name: item.name })}
                className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-white hover:bg-ink-soft"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {menuDishes.length > 0 && (
        <div>
          <p className="mb-2 font-mono text-[10px] text-ink-muted uppercase">{t('social.references.fromMenu')}</p>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {menuDishes.map(({ product, photo }) => {
              const picked = isPicked(product.id);
              return (
                <button
                  key={product.id}
                  type="button"
                  aria-pressed={picked}
                  disabled={!picked && full}
                  title={product.name}
                  onClick={() =>
                    picked
                      ? onRemove({ role, type: 'product', id: product.id, url: photo.url, name: product.name })
                      : onAdd([{ role, type: 'product', id: product.id, url: photo.url, name: product.name }])
                  }
                  className="flex w-16 shrink-0 flex-col items-center gap-1 disabled:opacity-40"
                >
                  <Plate src={photo.url} alt={product.name} className={cn('size-14 ring-2 transition', picked ? 'ring-brand' : 'ring-transparent')} />
                  <span className="w-full truncate text-center text-[11px] text-ink-muted">{product.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <input
        ref={input}
        type="file"
        accept={ACCEPTED.join(',')}
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) send(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="dark"
          size="sm"
          icon={<ImagePlus className="size-3.5" />}
          loading={upload.isPending}
          disabled={full}
          onClick={() => input.current?.click()}
        >
          {t('social.references.upload')}
        </Button>
        <span className="font-mono text-[10px] text-ink-muted">{full ? t('social.references.full') : t('wizard.photos.formats')}</span>
      </div>
      {upload.error && <ErrorText>{errorText(upload.error)}</ErrorText>}
    </section>
  );
}
