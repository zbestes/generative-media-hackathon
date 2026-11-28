import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Download, ImageDown, RefreshCw, Send, Sparkles, Trash2, Upload, Wand2, X } from 'lucide-react';
import type { GenerationRequestInput, MediaRef } from '../../../shared/schemas';
import { isGenerationPending, type ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { syncAfterPublish } from '../../lib/feastSync';
import { formatPrice } from '../../lib/format';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { MediaPreview } from '../generation/MediaPreview';
import { useLibrary } from '../library/LibraryContext';
import { useDropZone } from '../library/useDropZone';
import { Plate } from '../Plate';
import { Badge, Button, Card, ErrorText, Leader, buttonClass, cn } from '../ui';
import { DownloadLink } from '../DownloadLink';
import { ProductTextEditor, useProductTextSuggestion } from './ProductTextPanel';

interface ProductCardProps {
  projectId: string;
  product: ProductDTO;
  /** Üst paneldeki güncel üretim ayarları */
  request: GenerationRequestInput;
  canGenerate: boolean;
  /** Menü metni yazma: yalnızca read_write anahtar */
  canWriteFeast: boolean;
  /** Görsel yükleme: content_creator veya read_write anahtar */
  canPublishMedia: boolean;
  /** Toplu gönderim sürüyor: aynı ürün iki kez yüklenmesin diye tekil gönderim kilitli */
  publishLocked?: boolean;
  /** Toplu üretim için seçili mi */
  isSelected: boolean;
  onToggleSelect: () => void;
}

export function ProductCard({
  projectId,
  product,
  request,
  canGenerate,
  canWriteFeast,
  canPublishMedia: canPublish,
  publishLocked = false,
  isSelected,
  onToggleSelect,
}: ProductCardProps) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const fileInput = useRef<HTMLInputElement>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
  const base = `/projects/${projectId}/products/${product.id}`;

  const pending = product.generations.find((g) => isGenerationPending(g.status)) ?? null;
  const selected = product.generations.find((g) => g.id === product.selectedGenerationId) ?? null;
  const latest = product.generations[0] ?? null;
  const failed = latest?.status === 'failed' ? latest : null;
  const completed = product.generations.filter((g) => g.status === 'completed');
  const isPublished = Boolean(selected && product.publishedGenerationId === selected.id);
  const text = useProductTextSuggestion(projectId, product);

  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.append('image', file);
      return api(`${base}/source-image`, { method: 'POST', body: form });
    },
    onSuccess: refresh,
  });
  const generate = useMutation({
    mutationFn: () => api(`${base}/generate`, { method: 'POST', body: { request } }),
    onSuccess: refresh,
  });
  const regenerate = useMutation({
    mutationFn: (generationId: string) => api(`/generations/${generationId}/regenerate`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const select = useMutation({
    mutationFn: (generationId: string) => api(`${base}/select`, { method: 'POST', body: { generationId } }),
    onSuccess: refresh,
  });
  const removeGeneration = useMutation({
    mutationFn: (generationId: string) => api(`/generations/${generationId}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });
  const publish = useMutation({
    mutationFn: () => api(`${base}/publish`, { method: 'POST' }),
    onSuccess: () => {
      void refresh();
      // Gönderimden sonra feast'teki güncel menüyle eşitle.
      syncAfterPublish(projectId);
    },
  });
  const setSource = useMutation({
    mutationFn: (ref: MediaRef) => api(`${base}/source`, { method: 'PUT', body: { ref } }),
    onSuccess: refresh,
  });
  const clearSource = useMutation({
    mutationFn: () => api(`${base}/source`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  // Panelden bir görsel veya masaüstünden bir fotoğraf "Kaynak" alanına bırakılabilir.
  const { dragging } = useLibrary();
  const canDropImage = dragging?.kind === 'image' && dragging.key !== `product:${product.id}`;
  const sourceDrop = useDropZone({
    onItem: (item) => {
      if (item.kind === 'image' && item.key !== `product:${product.id}`) setSource.mutate(item.ref);
    },
    onFiles: (files) => {
      const image = Array.from(files).find((file) => file.type.startsWith('image/'));
      if (image) upload.mutate(image);
    },
  });

  const error =
    upload.error ??
    generate.error ??
    regenerate.error ??
    select.error ??
    removeGeneration.error ??
    publish.error ??
    setSource.error ??
    clearSource.error;
  const sourceUrl = product.sourceImageUrl ?? product.feastImageUrl;

  return (
    <Card className={cn('flex flex-col p-4 transition', isSelected && 'ring-2 ring-brand')}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <label className="flex min-w-0 grow cursor-pointer items-center gap-2.5">
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            aria-label={`${t('products.select')}: ${product.name}`}
            className="size-4 shrink-0 accent-brand"
          />
          <Plate src={product.feastImageUrl} className="size-10" />
          <div className="min-w-0 grow">
            <div className="flex items-baseline gap-2">
              <h3 className="truncate font-semibold">{product.name}</h3>
              <Leader />
              <span className="shrink-0 font-mono text-[13px]">{formatPrice(product.price, product.currency, locale)}</span>
            </div>
            {product.category && <p className="truncate text-xs text-ink-muted">{product.category}</p>}
          </div>
        </label>
        {isPublished && (
          // Yalnızca yeşil tik: yazı yer kaplıyordu; anlamı ekran okuyucuya ve üzerine gelince söylenir.
          <span title={t('products.published')} className="shrink-0">
            <Badge tone="success" className="px-1.5">
              <CheckCircle2 className="size-3.5" aria-hidden />
              <span className="sr-only">{t('products.published')}</span>
            </Badge>
          </span>
        )}
      </div>

      <div className="grid grid-cols-[2fr_3fr] gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('products.source')}</span>
          <div className="group/source relative" {...sourceDrop.handlers}>
            <MediaPreview
              fallbackUrl={sourceUrl}
              emptyLabel={t('products.noSource')}
              className={cn('aspect-square', (setSource.isPending || upload.isPending) && 'opacity-50')}
            />
            {(canDropImage || sourceDrop.isOver) && (
              <div
                className={cn(
                  'pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-2 text-center text-[11px] font-semibold text-brand',
                  sourceDrop.isOver ? 'border-brand bg-brand-soft/95' : 'border-brand/60 bg-white/70',
                )}
              >
                <ImageDown className="size-5" />
                {t('products.dropSource')}
              </div>
            )}
            {product.sourceImageUrl && !canDropImage && (
              <button
                type="button"
                onClick={() => clearSource.mutate()}
                aria-label={t('products.removeSource')}
                title={t('products.removeSource')}
                className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-white/95 text-ink shadow transition hover:bg-brand hover:text-white sm:opacity-0 sm:group-hover/source:opacity-100"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) upload.mutate(file);
              e.target.value = '';
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            icon={<Upload className="size-3.5" />}
            loading={upload.isPending}
            onClick={() => fileInput.current?.click()}
          >
            {product.sourceImageUrl ? t('products.replace') : t('products.upload')}
          </Button>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('products.generated')}</span>
          <MediaPreview
            generation={selected}
            pending={pending}
            failed={failed}
            emptyLabel={t('products.noGeneration')}
            className="aspect-square"
          />
        </div>
      </div>

      {completed.length > 1 && (
        <div className="mt-3">
          <span className="text-[11px] font-semibold tracking-wider text-ink/40 uppercase">{t('products.history')}</span>
          <div className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
            {completed.map((gen) => (
              <button
                key={gen.id}
                type="button"
                onClick={() => gen.id !== product.selectedGenerationId && select.mutate(gen.id)}
                className={cn(
                  'size-12 shrink-0 overflow-hidden rounded-lg ring-2 transition',
                  gen.id === product.selectedGenerationId ? 'ring-brand' : 'ring-transparent hover:ring-ink/20',
                )}
              >
                <img src={gen.mediaUrl ?? ''} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          icon={<Sparkles className="size-3.5" />}
          loading={generate.isPending}
          disabled={!canGenerate || Boolean(pending)}
          onClick={() => generate.mutate()}
        >
          {t('generation.generate')}
        </Button>
        {selected && (
          <Button
            size="sm"
            variant="secondary"
            icon={<RefreshCw className="size-3.5" />}
            loading={regenerate.isPending}
            disabled={Boolean(pending)}
            onClick={() => regenerate.mutate(selected.id)}
          >
            {t('generation.regenerate')}
          </Button>
        )}
        {!text.draft && (
          <Button
            size="sm"
            variant="secondary"
            icon={<Wand2 className="size-3.5" />}
            loading={text.suggest.isPending}
            onClick={() => text.suggest.mutate()}
          >
            {t('productText.suggest')}
          </Button>
        )}
        {selected && (
          <DownloadLink
            generation={selected}
            className={buttonClass('secondary', 'sm', 'px-2')}
            aria-label={t('common.download')}
            title={t('common.download')}
          >
            <Download className="size-3.5" />
          </DownloadLink>
        )}
        {selected && (
          <Button
            size="sm"
            variant="danger"
            icon={<Trash2 className="size-3.5" />}
            loading={removeGeneration.isPending}
            title={t('products.deleteGenerationTitle')}
            aria-label={t('products.deleteGenerationTitle')}
            className="px-2"
            onClick={() => {
              if (window.confirm(t('products.deleteGenerationConfirm'))) removeGeneration.mutate(selected.id);
            }}
          />
        )}
        {selected && !isPublished && (
          <Button
            size="sm"
            variant="dark"
            icon={<Send className="size-3.5" />}
            loading={publish.isPending}
            disabled={!canPublish || publishLocked}
            title={canPublish ? undefined : t('products.publishUnavailable')}
            onClick={() => publish.mutate()}
            className="ml-auto"
          >
            {t('products.publish')}
          </Button>
        )}
      </div>

      {selected && !isPublished && !canPublish && (
        <p className="mt-2 text-right text-xs text-ink-muted">{t('products.publishUnavailable')}</p>
      )}

      {error && (
        <div className="mt-3">
          <ErrorText>{errorText(error)}</ErrorText>
        </div>
      )}

      <ProductTextEditor text={text} canWriteFeast={canWriteFeast} />
    </Card>
  );
}
