import { useRef, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ImagePlus, Library, X, type LucideIcon } from 'lucide-react';
import type { AssetDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { droppedImage, type DroppedImage } from '../../lib/library';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { useDropZone } from '../library/useDropZone';
import { Button, ErrorText, cn } from '../ui';

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export interface UploadedItem {
  key: string;
  url: string | null;
  name: string;
}

interface Props {
  projectId: string;
  icon: LucideIcon;
  title: string;
  body: string;
  items: UploadedItem[];
  /** Toplam referans sınırına kalan yer */
  remaining: number;
  onUploaded: (assets: AssetDTO[]) => void;
  onRemove: (key: string) => void;
  /** Projenin kütüphanesinden (menü, yüklemeler, önceki tasarımlar) seçme penceresini açar */
  onOpenLibrary?: () => void;
  /** İçerik merkezinden sürüklenip bırakılan görsel */
  onDropImage?: (image: DroppedImage) => void;
  /** Başlığın altında gösterilecek ek içerik (ör. feast logosu) */
  children?: ReactNode;
}

/**
 * Birden fazla görsel yüklenebilen referans grubu (tıkla veya sürükle-bırak).
 * Dosyalar projenin içerik kütüphanesine de eklenir (menü/kampanya sayfasındaki panelde görünür).
 */
export function UploadGroup({ projectId, icon: Icon, title, body, items, remaining, onUploaded, onRemove, onOpenLibrary, onDropImage, children }: Props) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const full = remaining <= 0;

  const upload = useMutation({
    mutationFn: async (files: File[]) => {
      const form = new FormData();
      for (const file of files) form.append('files', file);
      return (await api<{ assets: AssetDTO[] }>(`/projects/${projectId}/assets`, { method: 'POST', body: form })).assets;
    },
    onSuccess: (assets) => {
      onUploaded(assets);
      return queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
    },
  });

  const send = (list: FileList | File[]) => {
    const files = Array.from(list).filter((file) => ACCEPTED.includes(file.type)).slice(0, Math.max(0, remaining));
    if (files.length) upload.mutate(files);
  };

  // Masaüstünden dosya ya da İçerik merkezinden görsel bırakılabilir.
  const { isOver: over, handlers } = useDropZone({
    disabled: full,
    onFiles: (files) => send(files),
    onItem: onDropImage
      ? (item) => {
          const image = droppedImage(item);
          if (image) onDropImage(image);
        }
      : undefined,
  });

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
          <h2 className="font-medium tracking-[-0.01em]">{title}</h2>
          <p className="text-sm text-ink-muted">{over ? t('branding.brand.drop') : body}</p>
        </div>
      </div>

      {children}

      {items.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.key} className="relative">
              <img src={item.url ?? ''} alt={item.name} className="size-20 rounded-sm bg-white object-contain p-1 ring-1 ring-ink/8" />
              <button
                type="button"
                onClick={() => onRemove(item.key)}
                aria-label={t('branding.brand.remove', { name: item.name })}
                className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-white hover:bg-ink-soft"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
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
        <Button variant="dark" size="sm" icon={<ImagePlus className="size-3.5" />} loading={upload.isPending} disabled={full} onClick={() => input.current?.click()}>
          {t('branding.brand.upload')}
        </Button>
        {onOpenLibrary && (
          <Button variant="ghost" size="sm" icon={<Library className="size-3.5" />} disabled={full} onClick={onOpenLibrary}>
            {t('branding.brand.library')}
          </Button>
        )}
        <span className="font-mono text-[10px] text-ink-muted">{full ? t('branding.brand.full') : t('wizard.photos.formats')}</span>
      </div>
      {upload.error && <ErrorText>{errorText(upload.error)}</ErrorText>}
    </section>
  );
}
