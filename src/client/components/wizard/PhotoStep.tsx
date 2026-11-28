import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, ImagePlus, Sparkles } from 'lucide-react';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { droppedImage } from '../../lib/library';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { Plate } from '../Plate';
import { useDropZone } from '../library/useDropZone';
import { Button, ErrorText, cn } from '../ui';
import { StepHeading } from './StepHeading';
import { productPhoto } from './state';

const ACCEPTED = 'image/jpeg,image/png,image/webp';

/** Adım 2 (isteğe bağlı): seçilen yemekler için elde fotoğraf varsa yükleme. */
export function PhotoStep({ projectId, products }: { projectId: string; products: ProductDTO[] }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={t('wizard.photos.title')}
        body={t('wizard.photos.body')}
        aside={<p className="font-mono text-xs text-ink-muted uppercase">{t('wizard.photos.optional')}</p>}
      />
      <ul className="flex flex-col gap-2">
        {products.map((product) => (
          <PhotoRow key={product.id} projectId={projectId} product={product} />
        ))}
      </ul>
    </div>
  );
}

function PhotoRow({ projectId, product }: { projectId: string; product: ProductDTO }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const input = useRef<HTMLInputElement>(null);
  const photo = productPhoto(product);

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return api(`/projects/${projectId}/products/${product.id}/source-image`, { method: 'POST', body: form });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
  });
  // İçerik merkezinden sürüklenen görsel (yükleme, üretim ya da başka bir menü fotoğrafı) yemeğin fotoğrafı olur.
  const pickFromHub = useMutation({
    mutationFn: (ref: { type: string; id: string }) =>
      api(`/projects/${projectId}/products/${product.id}/source`, { method: 'PUT', body: { ref } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) }),
  });

  // Satırın üstüne masaüstünden dosya ya da İçerik merkezinden görsel bırakmak yeterli.
  const { isOver: over, handlers } = useDropZone({
    onFiles: (files) => {
      const file = Array.from(files).find((f) => ACCEPTED.split(',').includes(f.type));
      if (file) upload.mutate(file);
    },
    onItem: (item) => {
      const image = droppedImage(item);
      if (image) pickFromHub.mutate({ type: image.type, id: image.id });
    },
  });
  const pending = upload.isPending || pickFromHub.isPending;
  const error = upload.error ?? pickFromHub.error;

  const status = photo?.from === 'upload' ? t('wizard.photos.usingUpload') : photo ? t('wizard.photos.usingMenu') : t('wizard.photos.fromScratch');

  return (
    <li
      {...handlers}
      className={cn(
        'flex flex-col gap-3 rounded-lg p-3 transition sm:flex-row sm:items-center sm:gap-4',
        over ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Plate src={photo?.url} alt={product.name} className={cn('size-16', pending && 'opacity-50')} />
        <div className="min-w-0">
          <p className="truncate font-medium tracking-[-0.01em]">{product.name}</p>
          <p className="flex items-center gap-1.5 text-sm text-ink-muted">
            {photo ? <Camera className="size-3.5 shrink-0" /> : <Sparkles className="size-3.5 shrink-0" />}
            {over ? t('wizard.photos.drop') : status}
          </p>
          {error && (
            <div className="mt-1.5">
              <ErrorText>{errorText(error)}</ErrorText>
            </div>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={ACCEPTED}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) upload.mutate(file);
          e.target.value = '';
        }}
      />
      <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
        <Button
          variant={photo?.from === 'upload' ? 'secondary' : 'dark'}
          size="sm"
          icon={<ImagePlus className="size-3.5" />}
          loading={pending}
          onClick={() => input.current?.click()}
        >
          {photo?.from === 'upload' ? t('wizard.photos.replace') : t('wizard.photos.upload')}
        </Button>
        <span className="font-mono text-[10px] text-ink-muted">{t('wizard.photos.formats')}</span>
      </div>
    </li>
  );
}
