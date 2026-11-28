import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, Clapperboard, Download, Hourglass, Info, Palette, RefreshCw, RotateCcw, Send } from 'lucide-react';
import type { CampaignDTO, GenerationDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { MediaPreview } from '../generation/MediaPreview';
import { Button, ErrorText, buttonClass, cn } from '../ui';
import { campaignRequest, campaignReview, videoOptions, type CampaignWizardState, type VideoTraits } from './campaignState';
import { StepHeading } from './StepHeading';
import { DownloadLink } from '../DownloadLink';

interface Props {
  projectId: string;
  campaign: CampaignDTO | undefined;
  state: CampaignWizardState;
  /** Varsayılan video modeli görselden mi üretir, ses verebilir mi */
  videoTraits: VideoTraits;
  /** Görsel yükleme / kampanya oluşturma yetkisi (content_creator veya read_write) */
  canPublish: boolean;
  onChange: (patch: Partial<CampaignWizardState>) => void;
  onChangeStyle: () => void;
  onRestart: () => void;
  onFinish: () => void;
}

/** Kampanya sihirbazı son adım: görsel/video sonuçları, yeniden üretme, feast'e kampanya olarak ekleme, indirme. */
export function CampaignReviewStep({
  projectId,
  campaign,
  state,
  videoTraits,
  canPublish,
  onChange,
  onChangeStyle,
  onRestart,
  onFinish,
}: Props) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const review = campaignReview(campaign);
  const base = `/projects/${projectId}/campaigns/${state.campaignId}`;
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });

  const generateImage = useMutation({
    mutationFn: () => api(`${base}/generate`, { method: 'POST', body: { kind: 'image', request: campaignRequest(state) } }),
    onSuccess: refresh,
  });
  const generateVideo = useMutation({
    mutationFn: () =>
      api(`${base}/generate`, {
        method: 'POST',
        body: { kind: 'video', request: campaignRequest(state), video: videoOptions(state, videoTraits) },
      }),
    onSuccess: () => {
      onChange({ videoStarted: true });
      return refresh();
    },
  });
  const choose = useMutation({
    mutationFn: (generationId: string) => api(`${base}/select`, { method: 'POST', body: { generationId } }),
    onSuccess: refresh,
  });
  const publish = useMutation({
    mutationFn: () => api(`${base}/publish`, { method: 'POST' }),
    onSuccess: refresh,
  });

  // Görsel + video istendiyse: görsel hazır olunca video o görselden (image-to-video) otomatik başlar.
  // "En son istenen görsel" beklenir: kullanıcı görünümü değiştirip yeniden ürettiyse eski görselden video yapılmaz.
  // Sunucu, tamamlanan son görseli kampanyanın seçili görseli yapar ve video onu kaynak alır.
  // Ref, StrictMode'daki çift effect çalışmasında ikinci isteği engeller.
  const autoStarted = useRef(false);
  const { mutate: startVideo } = generateVideo;
  // Model görsel kullanmıyorsa (ör. MiniMax metinden video) video "Oluştur" adımında zaten başlatıldı.
  const chainFromImage = state.wantImage && videoTraits.fromImage;
  useEffect(() => {
    if (!state.wantVideo || state.videoStarted || autoStarted.current) return;
    if (chainFromImage && !review.latestImageReady) return;
    autoStarted.current = true;
    startVideo();
  }, [state.wantVideo, state.videoStarted, chainFromImage, review.latestImageReady, startVideo]);

  const onFeast = Boolean(campaign?.feastCampaignId);
  const error = generateImage.error ?? generateVideo.error ?? choose.error ?? publish.error;

  if (onFeast && campaign) {
    return (
      <div className="flex flex-col items-start gap-5 rounded-lg bg-night p-8 text-white sm:p-12">
        <span className={cn('grid size-14 place-items-center rounded-full text-ink', campaign.feastPendingApproval ? 'bg-amber-200' : 'bg-lime')}>
          {campaign.feastPendingApproval ? <Hourglass className="size-7" /> : <CheckCircle2 className="size-7" />}
        </span>
        <div>
          <h1 className="text-[clamp(28px,4vw,44px)] leading-[1.05] font-medium tracking-[-0.04em]">
            {campaign.feastPendingApproval ? t('campaignWizard.review.donePendingTitle') : t('campaignWizard.review.doneTitle')}
          </h1>
          <p className="mt-2 max-w-xl text-night-muted">
            {campaign.feastPendingApproval ? t('campaignWizard.review.donePendingBody') : t('campaignWizard.review.doneBody')}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {review.chosenImage?.mediaUrl && <img src={review.chosenImage.mediaUrl} alt="" className="h-40 w-32 object-cover" />}
          {review.latestVideo && (
            <DownloadLink generation={review.latestVideo} className={buttonClass('secondary', 'sm')}>
              <Download className="size-3.5" />
              {t('campaignWizard.review.downloadVideo')}
            </DownloadLink>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onFinish}>{t('wizard.review.toProject')}</Button>
          <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={onRestart}>
            {t('campaignWizard.review.again')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={t('campaignWizard.review.title')}
        body={t('campaignWizard.review.body')}
        aside={
          <div>
            <Button variant="secondary" size="sm" icon={<Palette className="size-3.5" />} onClick={onChangeStyle}>
              {t('wizard.review.changeStyle')}
            </Button>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-[minmax(0,4fr)_minmax(0,3fr)]">
        {state.wantImage && (
          <section className="flex flex-col gap-3 rounded-lg bg-surface p-3">
            <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('campaignWizard.review.image')}</h2>
            <MediaPreview
              generation={composed(review.chosenImage)}
              pending={review.pendingImage}
              failed={review.failedImage}
              emptyLabel={t('wizard.review.waiting')}
              className="aspect-[1200/896] bg-white"
              fit="contain"
            />
            {review.completedImages.length > 1 && (
              <Attempts items={review.completedImages} chosenId={review.chosenImage?.id} onPick={(id) => choose.mutate(id)} label={t('wizard.review.attempts')} />
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="size-3.5" />}
                loading={generateImage.isPending}
                disabled={Boolean(review.pendingImage)}
                onClick={() => generateImage.mutate()}
              >
                {t('campaignWizard.review.retryImage')}
              </Button>
              {review.chosenImage && (
                <DownloadLink generation={review.chosenImage} className={buttonClass('ghost', 'sm')}>
                  <Download className="size-3.5" />
                  {t('wizard.review.download')}
                </DownloadLink>
              )}
            </div>
          </section>
        )}

        {state.wantVideo && (
          <section className="flex flex-col gap-3 rounded-lg bg-surface p-3">
            <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('campaignWizard.review.video')}</h2>
            {state.videoStarted || review.latestVideo || review.pendingVideo ? (
              <MediaPreview
                generation={review.latestVideo}
                pending={review.pendingVideo}
                failed={review.failedVideo}
                emptyLabel={t('wizard.review.waiting')}
                className="mx-auto aspect-[9/16] w-full max-w-[320px] bg-white"
              />
            ) : (
              <div className="mx-auto flex aspect-[9/16] w-full max-w-[320px] flex-col items-center justify-center gap-3 rounded-lg bg-white p-6 text-center text-sm text-ink-muted">
                <Clapperboard className="size-7 text-ink/30" />
                {chainFromImage && !review.failedImage ? (
                  t('campaignWizard.review.videoAfterImage')
                ) : (
                  <Button size="sm" loading={generateVideo.isPending} onClick={() => generateVideo.mutate()}>
                    {t('campaignWizard.review.startVideo')}
                  </Button>
                )}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              {(state.videoStarted || review.latestVideo) && (
                <Button
                  variant="secondary"
                  size="sm"
                  icon={<RefreshCw className="size-3.5" />}
                  loading={generateVideo.isPending}
                  disabled={Boolean(review.pendingVideo)}
                  onClick={() => generateVideo.mutate()}
                >
                  {t('campaignWizard.review.retryVideo')}
                </Button>
              )}
              {review.latestVideo && (
                <DownloadLink generation={review.latestVideo} className={buttonClass('ghost', 'sm')}>
                  <Download className="size-3.5" />
                  {t('campaignWizard.review.downloadVideo')}
                </DownloadLink>
              )}
            </div>
            <p className="flex items-start gap-1.5 text-xs text-ink-muted">
              <Info className="mt-px size-3.5 shrink-0" />
              {t('campaigns.videoNote')}
            </p>
          </section>
        )}
      </div>

      {error && <ErrorText>{errorText(error)}</ErrorText>}

      {/* Yayın / bitiş çubuğu */}
      <div className="flex flex-col gap-3 rounded-lg bg-night p-4 text-white sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-night-muted">
          {!state.wantImage
            ? t('campaignWizard.review.videoOnly')
            : !canPublish
              ? t('campaignWizard.review.readOnly')
              : review.chosenImage
                ? t('campaignWizard.review.publishHint')
                : t('wizard.review.waiting')}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="text-night-muted hover:bg-white/10 hover:text-white" onClick={onFinish}>
            {t('campaignWizard.review.finish')}
          </Button>
          {state.wantImage && canPublish && (
            <Button
              icon={<Send className="size-4" />}
              disabled={!review.chosenImage}
              loading={publish.isPending}
              onClick={() => window.confirm(t('campaignWizard.review.publishConfirm')) && publish.mutate()}
            >
              {t('campaigns.publish')}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Kampanya kreatifi: başlık, fırsat ve tarihlerin basıldığı kompozisyon varsa o gösterilir (feast'e temiz görsel gider). */
const composed = (gen: GenerationDTO | null): GenerationDTO | null => (gen?.composedUrl ? { ...gen, mediaUrl: gen.composedUrl } : gen);

function Attempts({ items, chosenId, onPick, label }: { items: GenerationDTO[]; chosenId?: string; onPick: (id: string) => void; label: string }) {
  const { t } = useI18n();
  return (
    <div>
      <p className="mb-1.5 font-mono text-[10px] text-ink-muted uppercase">{label}</p>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {items.map((gen) => {
          // Eleştirmen kararı (sunucu: campaign-creative.service): takılan deneme soluk gösterilir, nedeni ipucunda.
          const failed = gen.critique?.pass === false;
          const hint = [
            gen.conceptName,
            gen.isRepair ? t('campaignWizard.review.qcRepair') : null,
            gen.critique
              ? failed
                ? t('campaignWizard.review.qcFailed', { reason: gen.critique.differences[0] ?? '' })
                : gen.critique.score === null
                  ? t('campaignWizard.review.qcPassedUnscored')
                  : t('campaignWizard.review.qcPassed', { score: String(gen.critique.score) })
              : null,
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <button
              key={gen.id}
              type="button"
              title={hint || undefined}
              aria-label={hint || undefined}
              aria-pressed={gen.id === chosenId}
              onClick={() => gen.id !== chosenId && onPick(gen.id)}
              className={cn(
                'relative h-11 w-14 shrink-0 overflow-hidden ring-2 transition',
                gen.id === chosenId ? 'ring-brand' : 'ring-transparent hover:ring-ink/25',
                failed && 'opacity-45',
              )}
            >
              <img src={gen.composedUrl ?? gen.mediaUrl ?? ''} alt="" className="size-full bg-ink/5 object-contain" />
              {gen.critique?.pass && <span className="absolute right-0.5 bottom-0.5 size-2 rounded-full bg-lime" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
