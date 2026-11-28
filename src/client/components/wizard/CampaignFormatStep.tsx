import type { ReactNode } from 'react';
import { Check, Film, ImageIcon } from 'lucide-react';
import { VIDEO_DURATIONS } from '../../../shared/schemas';
import { useI18n } from '../../i18n';
import { Checkbox, Field, cn } from '../ui';
import type { CampaignWizardState, VideoTraits } from './campaignState';
import { StepHeading } from './StepHeading';

interface Props {
  state: CampaignWizardState;
  onChange: (patch: Partial<CampaignWizardState>) => void;
  videoTraits: VideoTraits;
}

/** Kampanya sihirbazı adım 4: ne üretilsin — görsel (feast + sosyal medya) ve/veya video (sosyal medya). */
export function CampaignFormatStep({ state, onChange, videoTraits }: Props) {
  const { t } = useI18n();

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('campaignWizard.format.title')} body={t('campaignWizard.format.body')} />

      <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
        <FormatCard
          active={state.wantImage}
          onClick={() => onChange({ wantImage: !state.wantImage })}
          icon={<ImageIcon className="size-5" />}
          title={t('campaignWizard.format.image')}
          body={t('campaignWizard.format.imageDesc')}
        />
        <FormatCard
          active={state.wantVideo}
          onClick={() => onChange({ wantVideo: !state.wantVideo })}
          icon={<Film className="size-5" />}
          title={t('campaignWizard.format.video')}
          body={t('campaignWizard.format.videoDesc')}
        />
      </div>

      {state.wantVideo && (
        <div className="flex max-w-3xl flex-col gap-4 rounded-lg bg-surface p-4 sm:flex-row sm:items-end sm:gap-8">
          <Field label={t('campaignWizard.format.duration')}>
            <div className="flex gap-2">
              {VIDEO_DURATIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={state.durationSec === d}
                  onClick={() => onChange({ durationSec: d })}
                  className={cn(
                    'rounded-sm px-4 py-2 font-mono text-sm ring-1 transition',
                    state.durationSec === d ? 'bg-ink text-white ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/30',
                  )}
                >
                  {t('generation.seconds', { count: d })}
                </button>
              ))}
            </div>
          </Field>
          {videoTraits.audio ? (
            <Checkbox
              label={t('campaignWizard.format.withAudio')}
              checked={state.withAudio}
              onChange={(e) => onChange({ withAudio: e.target.checked })}
              className="pb-2.5"
            />
          ) : (
            // Varsayılan video modeli ses üretmiyor ve sunucuda ayrı ses modeli tanımlı değil.
            <p className="pb-2.5 text-sm text-ink-muted">{t('campaignWizard.format.noAudio')}</p>
          )}
        </div>
      )}

      {!state.wantImage && !state.wantVideo && <p className="text-sm text-brand-text">{t('campaignWizard.format.needOne')}</p>}
      {state.wantImage && state.wantVideo && videoTraits.fromImage && (
        <p className="max-w-2xl text-sm text-ink-muted">{t('campaignWizard.format.chainHint')}</p>
      )}
    </div>
  );
}

function FormatCard(props: { active: boolean; onClick: () => void; icon: ReactNode; title: string; body: string }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      onClick={props.onClick}
      className={cn(
        'relative flex items-start gap-4 rounded-lg p-5 text-left transition',
        props.active ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface ring-1 ring-transparent hover:bg-sunken',
      )}
    >
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-full', props.active ? 'bg-brand text-ink' : 'bg-white text-ink-muted')}>
        {props.icon}
      </span>
      <span className="pr-6">
        <span className="block text-lg font-medium tracking-[-0.02em]">{props.title}</span>
        <span className="mt-0.5 block text-sm text-ink-muted">{props.body}</span>
      </span>
      {props.active && (
        <span className="absolute top-3 right-3 grid size-6 place-items-center rounded-full bg-brand text-ink">
          <Check className="size-3.5" />
        </span>
      )}
    </button>
  );
}
