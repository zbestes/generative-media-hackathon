import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Download, Palette, RefreshCw, RotateCcw, Send } from 'lucide-react';
import type { GenerationRequestInput } from '../../../shared/schemas';
import type { GenerationDTO, ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { MediaPreview } from '../generation/MediaPreview';
import { Badge, Button, ErrorText, buttonClass, cn } from '../ui';
import { StepHeading } from './StepHeading';
import { reviewInfo } from './state';

interface ReviewStepProps {
  projectId: string;
  products: ProductDTO[];
  startedAt: string | null;
  request: GenerationRequestInput;
  /** Anahtar görsel yükleyebiliyor mu (content_creator veya read_write) */
  canPublish: boolean;
  onChangeStyle: () => void;
  onRestart: () => void;
  onFinish: () => void;
}

const refresh = (projectId: string) => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });

/**
 * Menüye gönderme sunucuda ürünün *seçili* görselini kullanır. Kullanıcı denemeler arasından
 * farklı birini seçtiyse önce seçimi eşitle, sonra gönder.
 */
async function addToMenu(projectId: string, product: ProductDTO, chosen: GenerationDTO): Promise<void> {
  const base = `/projects/${projectId}/products/${product.id}`;
  if (product.selectedGenerationId !== chosen.id) {
    await api(`${base}/select`, { method: 'POST', body: { generationId: chosen.id } });
  }
  await api(`${base}/publish`, { method: 'POST' });
}

/** Adım 5: üretilen fotoğrafları gözden geçir, yeniden oluştur, menüye ekle. */
export function ReviewStep(props: ReviewStepProps) {
  const { projectId, products, startedAt, canPublish } = props;
  const { t } = useI18n();
  const errorText = useErrorText();
  const infos = products.map((product) => ({ product, ...reviewInfo(product, startedAt) }));
  const ready = infos.filter((i) => i.chosen);
  const toAdd = ready.filter((i) => !i.onMenu);
  const allOnMenu = infos.length > 0 && infos.every((i) => i.onMenu);

  const [bulk, setBulk] = useState<{ done: number; total: number } | null>(null);
  const [bulkErrors, setBulkErrors] = useState<Record<string, unknown>>({});

  // feast'te dakikada 30 yazma sınırı var; ürünler sırayla gönderilir (her biri 2 yazma).
  const addAll = async () => {
    const queue = toAdd.filter((i) => i.chosen);
    setBulk({ done: 0, total: queue.length });
    setBulkErrors({});
    for (const [index, item] of queue.entries()) {
      try {
        await addToMenu(projectId, item.product, item.chosen!);
      } catch (err) {
        setBulkErrors((prev) => ({ ...prev, [item.product.id]: err }));
      }
      setBulk({ done: index + 1, total: queue.length });
    }
    await refresh(projectId);
    setBulk(null);
  };

  if (allOnMenu && canPublish) {
    return (
      <div className="flex flex-col items-start gap-5 rounded-lg bg-night p-8 text-white sm:p-12">
        <span className="grid size-14 place-items-center rounded-full bg-lime text-ink">
          <CheckCircle2 className="size-7" />
        </span>
        <div>
          <h1 className="text-[clamp(28px,4vw,44px)] leading-[1.05] font-medium tracking-[-0.04em]">{t('wizard.review.doneTitle')}</h1>
          <p className="mt-2 max-w-xl text-night-muted">{t('wizard.review.doneBody')}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {ready.map(({ product, chosen }) => (
            <li key={product.id}>
              <img src={chosen!.mediaUrl ?? ''} alt={product.name} title={product.name} className="size-16 rounded-full object-cover ring-2 ring-white/20" />
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button onClick={props.onFinish}>{t('wizard.review.toProject')}</Button>
          <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={props.onRestart}>
            {t('wizard.review.again')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('wizard.review.title')} body={t('wizard.review.body')} />

      {/* İlerleme ve toplu işlem */}
      <div className="flex flex-col gap-3 rounded-lg bg-surface p-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <span className="font-mono text-xs text-ink-muted">{t('wizard.review.progress', { done: ready.length, total: infos.length })}</span>
          <span className="h-1.5 overflow-hidden rounded-full bg-white">
            <span className="block h-full bg-lime transition-all" style={{ width: `${(ready.length / Math.max(1, infos.length)) * 100}%` }} />
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" icon={<Palette className="size-3.5" />} onClick={props.onChangeStyle}>
            {t('wizard.review.changeStyle')}
          </Button>
          {canPublish && toAdd.length > 0 && (
            <Button size="sm" icon={<Send className="size-3.5" />} loading={Boolean(bulk)} onClick={() => void addAll()}>
              {bulk ? t('wizard.review.adding', { done: bulk.done, total: bulk.total }) : t('wizard.review.addAll', { count: toAdd.length })}
            </Button>
          )}
        </div>
      </div>
      {!canPublish && <p className="text-sm text-ink-muted">{t('wizard.review.readOnly')}</p>}

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {infos.map((info) => (
          <ReviewCard
            key={info.product.id}
            projectId={projectId}
            info={info}
            request={props.request}
            canPublish={canPublish}
            busy={Boolean(bulk)}
            bulkError={bulkErrors[info.product.id] ? errorText(bulkErrors[info.product.id]) : null}
          />
        ))}
      </ul>
    </div>
  );
}

type Info = ReturnType<typeof reviewInfo> & { product: ProductDTO };

function ReviewCard({
  projectId,
  info,
  request,
  canPublish,
  busy,
  bulkError,
}: {
  projectId: string;
  info: Info;
  request: GenerationRequestInput;
  canPublish: boolean;
  busy: boolean;
  bulkError: string | null;
}) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const { product, chosen, pending, failed, completed, onMenu } = info;
  const base = `/projects/${projectId}/products/${product.id}`;

  const retry = useMutation({
    mutationFn: () => api(`${base}/generate`, { method: 'POST', body: { request } }),
    onSuccess: () => refresh(projectId),
  });
  const choose = useMutation({
    mutationFn: (generationId: string) => api(`${base}/select`, { method: 'POST', body: { generationId } }),
    onSuccess: () => refresh(projectId),
  });
  const add = useMutation({
    mutationFn: () => addToMenu(projectId, product, chosen!),
    onSuccess: () => refresh(projectId),
  });

  const error = retry.error ?? choose.error ?? add.error;

  return (
    <li className={cn('flex flex-col gap-3 rounded-lg bg-surface p-3', onMenu && 'ring-2 ring-lime')}>
      <MediaPreview
        generation={chosen}
        pending={pending}
        failed={failed}
        emptyLabel={t('wizard.review.waiting')}
        className="aspect-square bg-white"
      />

      <div className="flex items-center justify-between gap-2">
        <p className="truncate font-medium tracking-[-0.01em]">{product.name}</p>
        {onMenu && (
          <Badge tone="success" className="shrink-0">
            <CheckCircle2 className="size-3" />
            {t('wizard.review.added')}
          </Badge>
        )}
      </div>

      {completed.length > 1 && (
        <div>
          <p className="mb-1.5 font-mono text-[10px] text-ink-muted uppercase">{t('wizard.review.attempts')}</p>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {completed.map((gen) => (
              <button
                key={gen.id}
                type="button"
                onClick={() => gen.id !== chosen?.id && choose.mutate(gen.id)}
                aria-pressed={gen.id === chosen?.id}
                className={cn(
                  'size-12 shrink-0 overflow-hidden rounded-full ring-2 transition',
                  gen.id === chosen?.id ? 'ring-brand' : 'ring-transparent hover:ring-ink/25',
                )}
              >
                <img src={gen.mediaUrl ?? ''} alt="" className="size-full object-cover" />
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-auto flex flex-wrap gap-2">
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="size-3.5" />}
          loading={retry.isPending}
          disabled={Boolean(pending) || busy}
          onClick={() => retry.mutate()}
        >
          {t('wizard.review.retry')}
        </Button>
        {chosen && (
          <a href={`/api/generations/${chosen.id}/download`} download className={buttonClass('ghost', 'sm')}>
            <Download className="size-3.5" />
            {t('wizard.review.download')}
          </a>
        )}
        {canPublish && chosen && !onMenu && (
          <Button
            size="sm"
            icon={<Send className="size-3.5" />}
            loading={add.isPending}
            disabled={busy}
            onClick={() => add.mutate()}
            className="ml-auto"
          >
            {t('wizard.review.add')}
          </Button>
        )}
      </div>

      {(error || bulkError) && <ErrorText>{error ? errorText(error) : bulkError}</ErrorText>}
    </li>
  );
}
