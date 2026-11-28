import { AlertTriangle, ImageIcon } from 'lucide-react';
import type { GenerationDTO, GenerationStatus } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { Badge, Spinner, cn } from '../ui';

export function StatusBadge({ status }: { status: GenerationStatus }) {
  const { t } = useI18n();
  const tone = status === 'completed' ? 'success' : status === 'failed' ? 'brand' : 'warning';
  return (
    <Badge tone={tone}>
      {(status === 'queued' || status === 'running') && <Spinner className="size-3 text-current" />}
      {t(`generation.status.${status}`)}
    </Badge>
  );
}

interface MediaPreviewProps {
  /** Gösterilecek (tamamlanmış) üretim */
  generation?: GenerationDTO | null;
  /** Devam eden üretim — önizlemenin üstünde durum katmanı gösterilir */
  pending?: GenerationDTO | null;
  /** Başarısız son üretim — hata mesajı gösterilir */
  failed?: GenerationDTO | null;
  /** Üretim yoksa gösterilecek görsel (ör. kaynak fotoğraf) */
  fallbackUrl?: string | null;
  emptyLabel: string;
  className?: string;
  /** contain: görsel kesilmeden kutuya sığdırılır (kampanya kreatifinde yazı kenarlarda olduğu için) */
  fit?: 'cover' | 'contain';
}

export function MediaPreview({ generation, pending, failed, fallbackUrl, emptyLabel, className, fit = 'cover' }: MediaPreviewProps) {
  const { t } = useI18n();
  const url = generation?.mediaUrl ?? fallbackUrl ?? null;
  const isVideo = generation?.mimeType?.startsWith('video/') ?? false;
  const isMock = generation?.mimeType === 'image/svg+xml';

  return (
    <div className={cn('checker relative overflow-hidden rounded-xl bg-surface ring-1 ring-ink/8', className)}>
      {url ? (
        isVideo ? (
          <video src={url} className="size-full object-cover" controls playsInline loop preload="metadata" />
        ) : (
          <img src={url} alt="" loading="lazy" className={cn('size-full', fit === 'contain' ? 'object-contain' : 'object-cover')} />
        )
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-ink/40">
          <ImageIcon className="size-6" />
          {emptyLabel}
        </div>
      )}

      {isMock && (
        <Badge tone="ink" className="absolute top-2 left-2 uppercase">
          {t('generation.mockMedia')}
        </Badge>
      )}

      {pending && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-ink/55 text-white backdrop-blur-[2px]">
          <Spinner className="size-6 text-white" />
          <span className="text-xs font-semibold">{t(`generation.status.${pending.status}`)}</span>
        </div>
      )}

      {!pending && failed && (
        <div
          className="absolute inset-x-2 bottom-2 flex items-start gap-1.5 rounded-lg bg-white/95 p-2 text-[11px] leading-snug text-brand shadow"
          title={failed.error ?? undefined}
        >
          <AlertTriangle className="mt-px size-3.5 shrink-0" />
          <span className="line-clamp-2">{failed.error ?? t('generation.status.failed')}</span>
        </div>
      )}
    </div>
  );
}
