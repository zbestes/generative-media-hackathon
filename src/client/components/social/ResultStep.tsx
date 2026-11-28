import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Clapperboard, Download, History, Palette, PenLine, RefreshCw, RotateCcw, Scissors } from 'lucide-react';
import type { GenerationDTO } from '../../../shared/types';
import { isGenerationPending } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { MediaPreview } from '../generation/MediaPreview';
import { Button, ErrorText, buttonClass, cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';
import {
  aspectClass,
  isVideoFormat,
  socialBrief,
  socialResult,
  type SocialVideoTraits,
  type SocialWizardState,
  type SocialWizardStep,
} from './socialState';
import { DownloadLink } from '../DownloadLink';
import { VideoEditor } from './VideoEditor';

interface Props {
  projectId: string;
  state: SocialWizardState;
  /** Projenin sosyal medya üretimleri (en yeniden eskiye) */
  generations: GenerationDTO[];
  videoTraits: SocialVideoTraits;
  onChange: (patch: Partial<SocialWizardState>) => void;
  /** Aynı tercihlerle baştan üret (görsel, video formatında kapak + video) */
  onRegenerate: () => void;
  regenerating: boolean;
  regenerateError: unknown;
  onEdit: (step: SocialWizardStep) => void;
  onRestart: () => void;
  onFinish: () => void;
}

const HISTORY_SIZE = 12;

/**
 * Son adım: önizleme, indirme, yeniden üretme. Video formatlarında kapak görseli ve video yan yana gösterilir;
 * image-to-video bir model seçildiyse video, kapak hazır olunca ondan başlatılır.
 */
export function ResultStep({
  projectId,
  state,
  generations,
  videoTraits,
  onChange,
  onRegenerate,
  regenerating,
  regenerateError,
  onEdit,
  onRestart,
  onFinish,
}: Props) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const { image, video, keyframe } = socialResult(state, generations);
  const wantsVideo = isVideoFormat(state);
  const chainFromImage = wantsVideo && videoTraits.fromImage;
  const ratio = aspectClass(state);

  // Video ya kapaktan (image-to-video modeli), ya animasyonun stil karesinden, ya da doğrudan referanslardan üretilir.
  type VideoSource = { sourceGenerationId?: string; styleFrameId?: string };
  const generateVideo = useMutation({
    mutationFn: async (source: VideoSource) =>
      (
        await api<{ generation: GenerationDTO }>(`/projects/${projectId}/social/generate`, {
          method: 'POST',
          body: { brief: socialBrief(state), output: 'video', ...source },
        })
      ).generation,
    onSuccess: (generation, source) => {
      onChange({
        videoGenerationId: generation.id,
        videoFromImageId: source.sourceGenerationId ?? null,
        videoFromKeyframeId: source.styleFrameId ?? null,
      });
      return queryClient.invalidateQueries({ queryKey: queryKeys.social(projectId) });
    },
  });

  // Kapak hazır olunca video ondan bir kez otomatik başlar. Kullanıcı yeni kapak isterse (yeniden oluştur)
  // yeni kapak beklenir; eski kapaktan video yapılmaz. Ref, StrictMode'daki çift effect'te ikinci isteği engeller.
  const started = useRef(new Set<string>());
  const { mutate: startVideo } = generateVideo;
  const coverReadyId = image?.status === 'completed' ? image.id : null;
  useEffect(() => {
    if (!chainFromImage || !coverReadyId) return;
    if (state.videoFromImageId === coverReadyId || started.current.has(coverReadyId)) return;
    started.current.add(coverReadyId);
    startVideo({ sourceGenerationId: coverReadyId });
  }, [chainFromImage, coverReadyId, state.videoFromImageId, startVideo]);

  // Animasyon: stil karesi hazır olunca video ondan bir kez otomatik başlar (her çekim o görünümde kalır).
  const animatedChain = wantsVideo && !chainFromImage && Boolean(state.keyframeGenerationId);
  const keyframeReadyId = keyframe?.status === 'completed' ? keyframe.id : null;
  useEffect(() => {
    if (!animatedChain || !keyframeReadyId) return;
    if (state.videoFromKeyframeId === keyframeReadyId || started.current.has(keyframeReadyId)) return;
    started.current.add(keyframeReadyId);
    startVideo({ styleFrameId: keyframeReadyId });
  }, [animatedChain, keyframeReadyId, state.videoFromKeyframeId, startVideo]);
  const videoSource = (): VideoSource =>
    animatedChain ? { styleFrameId: keyframeReadyId ?? undefined } : chainFromImage ? { sourceGenerationId: coverReadyId ?? undefined } : {};

  // Video formatında kapak görseli Reels kapağı olarak ayrıca gösterilir (başlık ve logo yalnızca kapakta).
  const showCover = !wantsVideo || chainFromImage || Boolean(state.imageGenerationId);
  // Düzenleme yalnızca tamamlanmış gerçek videoda (mock moddaki yer tutucu görsel düzenlenemez).
  const editableVideo = wantsVideo && video?.status === 'completed' && Boolean(video.mimeType?.startsWith('video/'));
  const [editing, setEditing] = useState(false);
  const main = wantsVideo ? video : image;
  const busy = [image, video, keyframe].some((gen) => gen && isGenerationPending(gen.status)) || regenerating || generateVideo.isPending;
  const ready = main?.status === 'completed';
  const error = regenerateError ?? generateVideo.error;
  const history = generations.filter((g) => g.status === 'completed' && g.id !== image?.id && g.id !== video?.id).slice(0, HISTORY_SIZE);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={ready ? t('social.result.readyTitle') : t('social.result.pendingTitle')}
        body={
          ready
            ? t('social.result.readyBody')
            : !wantsVideo
              ? t('social.result.pendingBody')
              : chainFromImage
                ? t('social.result.pendingVideoBody')
                : animatedChain
                  ? t('social.result.pendingAnimatedBody')
                  : t('social.result.pendingParallelBody')
        }
        aside={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Palette className="size-3.5" />} onClick={() => onEdit('style')}>
              {t('social.result.changeStyle')}
            </Button>
            <Button variant="secondary" size="sm" icon={<PenLine className="size-3.5" />} onClick={() => onEdit('details')}>
              {t('social.result.changeText')}
            </Button>
          </div>
        }
      />

      <div className={cn('grid gap-4', wantsVideo && showCover && 'md:grid-cols-2')}>
        {showCover && (
          <ResultPanel
            title={wantsVideo ? t('social.result.cover') : t(`social.format.options.${state.format ?? 'instagram_post'}.title`)}
            generation={image}
            ratio={ratio}
            emptyLabel={t('wizard.review.waiting')}
            downloadLabel={t('wizard.review.download')}
          />
        )}
        {wantsVideo && (
          <ResultPanel
            title={t('social.result.video')}
            generation={video}
            ratio={ratio}
            emptyLabel={t('wizard.review.waiting')}
            downloadLabel={t('campaignWizard.review.downloadVideo')}
            placeholder={
              !video && (
                <div className={cn('mx-auto flex w-full flex-col items-center justify-center gap-3 rounded-lg bg-white p-6 text-center text-sm text-ink-muted', ratio, ratioWidth(ratio))}>
                  <Clapperboard className="size-7 text-ink/30" />
                  {animatedChain ? (
                    keyframe?.status === 'failed' ? (
                      t('social.result.keyframeFailed')
                    ) : keyframeReadyId ? (
                      <Button size="sm" loading={generateVideo.isPending} onClick={() => startVideo({ styleFrameId: keyframeReadyId })}>
                        {t('campaignWizard.review.startVideo')}
                      </Button>
                    ) : (
                      t('social.result.videoAfterKeyframe')
                    )
                  ) : !chainFromImage ? (
                    <Button size="sm" loading={generateVideo.isPending} onClick={() => startVideo({})}>
                      {t('campaignWizard.review.startVideo')}
                    </Button>
                  ) : image?.status === 'failed' ? (
                    t('social.result.coverFailed')
                  ) : coverReadyId ? (
                    <Button size="sm" loading={generateVideo.isPending} onClick={() => startVideo({ sourceGenerationId: coverReadyId })}>
                      {t('campaignWizard.review.startVideo')}
                    </Button>
                  ) : (
                    t('social.result.videoAfterCover')
                  )}
                </div>
              )
            }
          />
        )}
      </div>

      {animatedChain && keyframe && (
        <section className="flex items-center gap-4 rounded-lg bg-surface p-3">
          <MediaPreview
            generation={keyframe.status === 'completed' ? keyframe : null}
            pending={isGenerationPending(keyframe.status) ? keyframe : null}
            failed={keyframe.status === 'failed' ? keyframe : null}
            emptyLabel={t('wizard.review.waiting')}
            className={cn('w-24 shrink-0 bg-white', ratio)}
          />
          <div className="min-w-0">
            <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('social.result.keyframe')}</h2>
            <p className="mt-1 text-sm text-ink-muted">{t('social.result.keyframeHint')}</p>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" icon={<RefreshCw className="size-4" />} loading={regenerating} disabled={busy} onClick={onRegenerate}>
          {wantsVideo ? t('social.result.regenerateAll') : t('social.result.regenerate')}
        </Button>
        {wantsVideo && (video || !chainFromImage) && (
          <Button
            variant="ghost"
            icon={<Clapperboard className="size-4" />}
            loading={generateVideo.isPending}
            disabled={busy || (chainFromImage && !coverReadyId) || (animatedChain && !keyframeReadyId)}
            onClick={() => startVideo(videoSource())}
          >
            {t('social.result.regenerateVideo')}
          </Button>
        )}
        {editableVideo && (
          <Button variant="ghost" icon={<Scissors className="size-4" />} aria-expanded={editing} onClick={() => setEditing((open) => !open)}>
            {editing ? t('social.edit.close') : t('social.edit.open')}
          </Button>
        )}
      </div>

      {video?.edit && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          {t(video.edit.mode === 'trim' ? 'social.edit.versionTrim' : 'social.edit.versionRegenerate', {
            start: video.edit.start.toFixed(1),
            end: video.edit.end.toFixed(1),
          })}
          <Button variant="ghost" size="sm" icon={<History className="size-3.5" />} onClick={() => onChange({ videoGenerationId: video.edit!.parentId })}>
            {t('social.edit.previous')}
          </Button>
        </p>
      )}

      {editing && editableVideo && video && (
        <VideoEditor
          key={video.id}
          projectId={projectId}
          video={video}
          onVersion={(generation) => {
            onChange({ videoGenerationId: generation.id });
            setEditing(false);
          }}
        />
      )}

      {error ? <ErrorText>{errorText(error)}</ErrorText> : null}

      {history.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('social.result.history')}</h2>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {history.map((gen) => (
              <li key={gen.id} className="group relative h-28 w-20 shrink-0 overflow-hidden rounded-sm bg-surface ring-1 ring-ink/8">
                {gen.mimeType?.startsWith('video/') ? (
                  <video src={gen.mediaUrl ?? ''} className="size-full object-cover" muted playsInline preload="metadata" />
                ) : (
                  <img src={gen.mediaUrl ?? ''} alt="" loading="lazy" className="size-full object-cover" />
                )}
                <DownloadLink
                  generation={gen}
                  aria-label={t('wizard.review.download')}
                  className="absolute inset-0 grid place-items-center bg-ink/50 text-white opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Download className="size-5" />
                </DownloadLink>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3 rounded-lg bg-night p-4 text-white sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-night-muted">{t('social.result.shareHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="text-night-muted hover:bg-white/10 hover:text-white" icon={<RotateCcw className="size-4" />} onClick={onRestart}>
            {t('social.result.again')}
          </Button>
          <Button onClick={onFinish}>{t('campaignWizard.review.finish')}</Button>
        </div>
      </div>
    </div>
  );
}

/** Dikey içerikler ekranı kaplamasın diye önizleme genişliği orana göre sınırlanır. */
function ratioWidth(ratio: string): string {
  if (ratio === 'aspect-[9/16]') return 'max-w-[340px]';
  if (ratio === 'aspect-video') return 'max-w-[720px]';
  return 'max-w-[460px]';
}

function ResultPanel(props: {
  title: string;
  generation: GenerationDTO | null;
  ratio: string;
  emptyLabel: string;
  downloadLabel: string;
  placeholder?: ReactNode;
}) {
  const { generation: gen } = props;
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface p-3">
      <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{props.title}</h2>
      {props.placeholder || (
        <MediaPreview
          generation={gen?.status === 'completed' ? gen : null}
          pending={gen && isGenerationPending(gen.status) ? gen : null}
          failed={gen?.status === 'failed' ? gen : null}
          emptyLabel={props.emptyLabel}
          className={cn('mx-auto w-full bg-white', props.ratio, ratioWidth(props.ratio))}
        />
      )}
      {gen?.status === 'completed' && (
        <DownloadLink generation={gen} className={buttonClass('primary', 'md', 'self-center')}>
          <Download className="size-4" />
          {props.downloadLabel}
        </DownloadLink>
      )}
    </section>
  );
}
