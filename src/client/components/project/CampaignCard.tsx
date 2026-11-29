import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { CalendarDays, CheckCircle2, ChevronDown, Download, Film, Hourglass, ImageIcon, Info, Send, Sparkles, Trash2 } from 'lucide-react';
import { VIDEO_DURATIONS } from '../../../shared/schemas';
import { isGenerationPending, type CampaignDTO, type GenerationDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { formatDate } from '../../lib/format';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { GenerationForm } from '../generation/GenerationForm';
import { useKindModels } from '../generation/ModelPicker';
import { MediaPreview } from '../generation/MediaPreview';
import { createGenerationState, isGenerationStateValid, toGenerationRequest } from '../generation/state';
import { Badge, Button, Card, Checkbox, ErrorText, Field, Input, Select, buttonClass, cn } from '../ui';
import { DownloadLink } from '../DownloadLink';

type MediaKind = 'image' | 'video';

interface CampaignCardProps {
  projectId: string;
  campaign: CampaignDTO;
  /** Kampanya oluşturma: content_creator veya read_write anahtar */
  canPublishMedia: boolean;
  /**
   * Açık kart üretim formunu ve çıktıları gösterir; kapalı kart yalnızca özet satırıdır. Birden çok kampanyada her
   * kart tüm formu gösterince ekran kendini tekrarlıyor gibi görünüyordu (2026-11-28). Form durumu kapanınca kaybolmaz.
   */
  open: boolean;
  onToggle: () => void;
}

export function CampaignCard({ projectId, campaign, canPublishMedia, open, onToggle }: CampaignCardProps) {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  // feast POST /campaigns başlangıç ve bitiş tarihini zorunlu tutar.
  const hasDates = Boolean(campaign.startsAt && campaign.endsAt);
  const canPublish = canPublishMedia && hasDates;
  const publishBlockedReason = !canPublishMedia ? t('campaigns.publishReadOnly') : !hasDates ? t('campaigns.publishNeedsDates') : null;
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.project(projectId) });
  const base = `/projects/${projectId}/campaigns/${campaign.id}`;

  const [kind, setKind] = useState<MediaKind>('image');
  const [form, setForm] = useState(() => createGenerationState({ aspectRatio: '4:5' }));
  const [video, setVideo] = useState({ durationSec: 5 as (typeof VIDEO_DURATIONS)[number], withAudio: true, audioPrompt: '' });

  const generationKind = kind === 'image' ? 'campaign_image' : 'campaign_video';
  const { allowedKeys } = useKindModels(generationKind, form.advanced.modelKey);

  const images = campaign.generations.filter((g) => g.kind === 'campaign_image');
  const videos = campaign.generations.filter((g) => g.kind === 'campaign_video');
  const selectedImage = images.find((g) => g.id === campaign.selectedImageGenerationId && g.status === 'completed') ?? null;
  const isPublished = Boolean(campaign.feastCampaignId);

  const switchKind = (next: MediaKind) => {
    setKind(next);
    // Görsel ↔ video geçişinde model türe özgü olduğundan seçimi varsayılana sıfırla.
    setForm((f) => ({ ...f, advanced: { ...f.advanced, modelKey: '', aspectRatio: next === 'image' ? '4:5' : '9:16' } }));
  };

  const generate = useMutation({
    mutationFn: () =>
      api(`${base}/generate`, {
        method: 'POST',
        body: {
          kind,
          request: toGenerationRequest(form, allowedKeys),
          video:
            kind === 'video'
              ? {
                  durationSec: video.durationSec,
                  withAudio: video.withAudio,
                  audioPrompt: form.mode === 'advanced' && video.withAudio ? video.audioPrompt.trim() || undefined : undefined,
                }
              : undefined,
        },
      }),
    onSuccess: refresh,
  });
  const select = useMutation({
    mutationFn: (generationId: string) => api(`${base}/select`, { method: 'POST', body: { generationId } }),
    onSuccess: refresh,
  });
  const publish = useMutation({
    mutationFn: () => api(`${base}/publish`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () => api(base, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  const error = generate.error ?? select.error ?? publish.error ?? remove.error;
  const dates = [campaign.startsAt, campaign.endsAt].filter(Boolean).map((d) => formatDate(d!, locale));

  return (
    <Card className="overflow-hidden">
      <div className={cn('flex flex-col gap-3 p-5 sm:flex-row sm:items-start sm:justify-between', open && 'border-b border-ink/8')}>
        <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-w-0 flex-1 items-start gap-3 text-left">
          {selectedImage?.mediaUrl && !open && (
            <img src={selectedImage.mediaUrl} alt="" className="size-14 shrink-0 rounded-md object-cover ring-1 ring-ink/10" />
          )}
          <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-bold">{campaign.title}</h3>
            {isPublished &&
              (campaign.feastPendingApproval ? (
                // content_creator anahtarı: kampanya feast'te var ama sahibi konsoldan onaylayana kadar yayında değil.
                <span title={t('campaigns.pendingApprovalHint')}>
                  <Badge tone="warning">
                    <Hourglass className="size-3" />
                    {t('campaigns.pendingApproval')}
                  </Badge>
                </span>
              ) : (
                <Badge tone="success">
                  <CheckCircle2 className="size-3" />
                  {t('campaigns.published')}
                </Badge>
              ))}
          </div>
          {campaign.description && <p className="mt-1 max-w-2xl text-sm text-ink-muted">{campaign.description}</p>}
          {dates.length > 0 && (
            <p className="mt-2 flex items-center gap-1.5 text-xs text-ink-muted">
              <CalendarDays className="size-3.5" />
              {dates.join(' → ')}
            </p>
          )}
          </div>
          <ChevronDown
            aria-label={open ? t('campaigns.hideDetails') : t('campaigns.showDetails')}
            className={cn('mt-1 size-5 shrink-0 text-ink-muted transition-transform', open && 'rotate-180')}
          />
        </button>
        <Button
          variant="danger"
          size="sm"
          icon={<Trash2 className="size-3.5" />}
          loading={remove.isPending}
          onClick={() => window.confirm(t('campaigns.deleteConfirm')) && remove.mutate()}
        >
          {t('common.delete')}
        </Button>
      </div>

      {open && (
      <div className="grid gap-6 p-5 2xl:grid-cols-[3fr_2fr]">
        {/* Üretim ayarları */}
        <div className="flex flex-col gap-5">
          <div className="inline-flex self-start rounded-xl bg-surface p-1 ring-1 ring-ink/8">
            {(['image', 'video'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => switchKind(k)}
                aria-pressed={kind === k}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition',
                  kind === k ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink',
                )}
              >
                {k === 'image' ? <ImageIcon className="size-4" /> : <Film className="size-4" />}
                {k === 'image' ? t('generation.kindImage') : t('generation.kindVideo')}
              </button>
            ))}
          </div>

          <GenerationForm
            value={form}
            onChange={setForm}
            kind={generationKind}
            promptVariables={['campaign', 'description', 'restaurant']}
            targetLabel={campaign.title}
            showSourceToggle={kind === 'video'}
          />

          {kind === 'video' && (
            <div className="grid gap-4 rounded-xl bg-surface p-4 ring-1 ring-ink/8 sm:grid-cols-2">
              <Field label={t('generation.duration')}>
                <Select
                  value={video.durationSec}
                  onChange={(e) => setVideo({ ...video, durationSec: Number(e.target.value) as (typeof VIDEO_DURATIONS)[number] })}
                >
                  {VIDEO_DURATIONS.map((d) => (
                    <option key={d} value={d}>
                      {t('generation.seconds', { count: d })}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex items-end pb-2.5">
                <Checkbox
                  label={t('generation.withAudio')}
                  checked={video.withAudio}
                  onChange={(e) => setVideo({ ...video, withAudio: e.target.checked })}
                />
              </div>
              {form.mode === 'advanced' && video.withAudio && (
                <Field label={t('generation.audioPrompt')} optional={t('common.optional')} className="sm:col-span-2">
                  <Input
                    value={video.audioPrompt}
                    maxLength={500}
                    onChange={(e) => setVideo({ ...video, audioPrompt: e.target.value })}
                    placeholder={t('generation.audioPromptPlaceholder')}
                  />
                </Field>
              )}
            </div>
          )}

          <Button
            className="self-start"
            icon={<Sparkles className="size-4" />}
            disabled={!isGenerationStateValid(form)}
            loading={generate.isPending}
            onClick={() => generate.mutate()}
          >
            {t('generation.generate')}
          </Button>
        </div>

        {/* Çıktılar */}
        <div className="flex flex-col gap-5">
          <section>
            <h4 className="mb-2 text-sm font-bold">{t('campaigns.images')}</h4>
            {images.length === 0 ? (
              <p className="text-xs text-ink/40">{t('campaigns.noOutputs')}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {images.map((gen) => (
                  <OutputTile
                    key={gen.id}
                    gen={gen}
                    selected={gen.id === selectedImage?.id}
                    onSelect={() => gen.status === 'completed' && gen.id !== selectedImage?.id && select.mutate(gen.id)}
                  />
                ))}
              </div>
            )}
            {selectedImage && !isPublished && (
              <Button
                size="sm"
                variant="dark"
                className="mt-3"
                icon={<Send className="size-3.5" />}
                loading={publish.isPending}
                disabled={!canPublish}
                title={publishBlockedReason ?? undefined}
                onClick={() => publish.mutate()}
              >
                {t('campaigns.publish')}
              </Button>
            )}
            {selectedImage && !isPublished && publishBlockedReason && (
              <p className="mt-2 text-xs text-ink-muted">{publishBlockedReason}</p>
            )}
          </section>

          <section>
            <h4 className="mb-2 text-sm font-bold">{t('campaigns.videos')}</h4>
            <p className="mb-2 flex items-start gap-1.5 text-xs text-ink-muted">
              <Info className="mt-px size-3.5 shrink-0" />
              {t('campaigns.videoNote')}
            </p>
            {videos.length === 0 ? (
              <p className="text-xs text-ink/40">{t('campaigns.noOutputs')}</p>
            ) : (
              <div className="grid grid-cols-2 gap-3">
                {videos.map((gen) => (
                  <div key={gen.id} className="flex flex-col gap-1.5">
                    <MediaPreview
                      generation={gen.status === 'completed' ? gen : null}
                      pending={isGenerationPending(gen.status) ? gen : null}
                      failed={gen.status === 'failed' ? gen : null}
                      emptyLabel=""
                      className="aspect-[9/16]"
                    />
                    {gen.status === 'completed' && (
                      <DownloadLink generation={gen} className={buttonClass('secondary', 'sm')}>
                        <Download className="size-3.5" />
                        {t('common.download')}
                      </DownloadLink>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
      )}

      {error && (
        <div className="px-5 pb-5">
          <ErrorText>{errorText(error)}</ErrorText>
        </div>
      )}
    </Card>
  );
}

function OutputTile({ gen, selected, onSelect }: { gen: GenerationDTO; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn('rounded-xl ring-2 ring-offset-2 transition', selected ? 'ring-brand' : 'ring-transparent hover:ring-ink/15')}
    >
      <MediaPreview
        generation={gen.status === 'completed' ? gen : null}
        pending={isGenerationPending(gen.status) ? gen : null}
        failed={gen.status === 'failed' ? gen : null}
        emptyLabel=""
        className="aspect-[4/5]"
      />
    </button>
  );
}
