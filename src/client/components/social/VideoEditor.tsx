import { useEffect, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Play, Scissors, Sparkles } from 'lucide-react';
import type { GenerationDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { Button, ErrorText, Field, Input } from '../ui';

/** Sunucudaki sınırlarla aynı (services/video-edit.service). */
const MIN_REGENERATE = 1;
const MAX_REGENERATE = 8;
const MIN_LEFT = 1;
/** H3 Max 480P fiyatı (fal): saniye başına ~$0.05; yalnızca yeniden üretilen saniyeler ücretlenir. */
const PRICE_PER_SECOND = 0.05;
const STEP = 0.1;

interface Props {
  projectId: string;
  video: GenerationDTO;
  /** Yeni sürüm oluşunca (kesme hemen, yeniden üretim kuyrukta) */
  onVersion: (generation: GenerationDTO) => void;
}

const round = (value: number) => Math.round(value / STEP) * STEP;

/**
 * Videonun beğenilmeyen kısmını seçip kesme ya da yapay zekâya yeniden ürettirme. Her işlem yeni bir sürüm üretir;
 * kaynak video silinmez. Yeniden üretimde yalnızca seçilen saniyeler üretilir, ses kaynaktan korunur.
 */
export function VideoEditor({ projectId, video, onVersion }: Props) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const player = useRef<HTMLVideoElement>(null);
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [note, setNote] = useState('');

  // Seçim oynatılırken bitişte durdurulur.
  const stopAt = useRef<number | null>(null);
  useEffect(() => {
    const el = player.current;
    if (!el) return;
    const onTime = () => {
      if (stopAt.current !== null && el.currentTime >= stopAt.current) {
        el.pause();
        stopAt.current = null;
      }
    };
    el.addEventListener('timeupdate', onTime);
    return () => {
      el.removeEventListener('timeupdate', onTime);
    };
  }, []);

  const base = `/projects/${projectId}/social/videos/${video.id}`;
  const done = (generation: GenerationDTO) => {
    onVersion(generation);
    return queryClient.invalidateQueries({ queryKey: queryKeys.social(projectId) });
  };
  const trim = useMutation({
    mutationFn: async () => (await api<{ generation: GenerationDTO }>(`${base}/trim`, { method: 'POST', body: { start, end } })).generation,
    onSuccess: done,
  });
  const regenerate = useMutation({
    mutationFn: async () =>
      (
        await api<{ generation: GenerationDTO }>(`${base}/regenerate-segment`, {
          method: 'POST',
          body: { start, end, note: note.trim() || undefined },
        })
      ).generation,
    onSuccess: done,
  });

  const length = Number((end - start).toFixed(1));
  const canRegenerate = length >= MIN_REGENERATE && length <= MAX_REGENERATE;
  const canTrim = length >= 0.2 && duration - length >= MIN_LEFT;
  const busy = trim.isPending || regenerate.isPending;
  const error = trim.error ?? regenerate.error;

  const playSelection = () => {
    const el = player.current;
    if (!el) return;
    el.currentTime = start;
    stopAt.current = end;
    void el.play();
  };

  const left = duration ? (start / duration) * 100 : 0;
  const width = duration ? ((end - start) / duration) * 100 : 0;

  return (
    <section className="flex flex-col gap-4 rounded-lg bg-surface p-4 sm:p-5">
      <div>
        <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('social.edit.title')}</h2>
        <p className="mt-1 text-sm text-ink-muted">{t('social.edit.body')}</p>
      </div>

      <video
        ref={player}
        src={video.mediaUrl ?? undefined}
        controls
        playsInline
        preload="metadata"
        className="mx-auto max-h-[420px] rounded-sm bg-white"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (!Number.isFinite(d)) return;
          setDuration(d);
          // Başlangıçta ortadaki 2 saniye seçili gelir.
          const mid = d / 2;
          setStart(round(Math.max(0, mid - 1)));
          setEnd(round(Math.min(d, mid + 1)));
        }}
      />

      {duration > 0 && (
        <>
          <div className="relative h-2 rounded-full bg-white ring-1 ring-ink/10" aria-hidden>
            <span className="absolute inset-y-0 rounded-full bg-brand" style={{ left: `${left}%`, width: `${width}%` }} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('social.edit.start', { time: start.toFixed(1) })} htmlFor="edit-start">
              <input
                id="edit-start"
                type="range"
                min={0}
                max={duration}
                step={STEP}
                value={start}
                onChange={(e) => {
                  const value = round(Number(e.target.value));
                  setStart(Math.min(value, end - STEP));
                  if (player.current) player.current.currentTime = value;
                }}
                className="w-full accent-brand"
              />
            </Field>
            <Field label={t('social.edit.end', { time: end.toFixed(1) })} htmlFor="edit-end">
              <input
                id="edit-end"
                type="range"
                min={0}
                max={duration}
                step={STEP}
                value={end}
                onChange={(e) => {
                  const value = round(Number(e.target.value));
                  setEnd(Math.max(value, start + STEP));
                  if (player.current) player.current.currentTime = value;
                }}
                className="w-full accent-brand"
              />
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" icon={<Play className="size-3.5" />} onClick={playSelection}>
              {t('social.edit.play', { seconds: length.toFixed(1) })}
            </Button>
            <Button variant="secondary" size="sm" icon={<Scissors className="size-3.5" />} disabled={!canTrim || busy} loading={trim.isPending} onClick={() => trim.mutate()}>
              {t('social.edit.trim')}
            </Button>
          </div>

          <div className="flex flex-col gap-3 rounded-lg bg-white p-3 ring-1 ring-ink/8">
            <Field label={t('social.edit.note')} optional={t('common.optional')} htmlFor="edit-note">
              <Input
                id="edit-note"
                value={note}
                maxLength={300}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t('social.edit.notePlaceholder')}
              />
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <Button icon={<Sparkles className="size-4" />} disabled={!canRegenerate || busy} loading={regenerate.isPending} onClick={() => regenerate.mutate()}>
                {t('social.edit.regenerate')}
              </Button>
              <span className="text-xs text-ink-muted">
                {canRegenerate
                  ? t('social.edit.cost', { seconds: length.toFixed(1), cost: (length * PRICE_PER_SECOND).toFixed(2) })
                  : t('social.edit.limits', { min: MIN_REGENERATE, max: MAX_REGENERATE })}
              </span>
            </div>
          </div>
        </>
      )}

      {error ? <ErrorText>{errorText(error)}</ErrorText> : null}
    </section>
  );
}
