import type { ReactNode } from 'react';
import { Film, Info } from 'lucide-react';
import { VIDEO_DURATIONS } from '../../../shared/schemas';
import {
  SOCIAL_AD_RATIOS,
  SOCIAL_CAMERA_MOVES,
  SOCIAL_EXTRA_MAX,
  SOCIAL_HEADLINE_MAX,
  SOCIAL_HIGHLIGHT_MAX,
  SOCIAL_MUSIC,
} from '../../../shared/social';
import { useI18n } from '../../i18n';
import { Field, Input, Textarea, cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';
import { isVideoFormat, type SocialVideoTraits, type SocialWizardState } from './socialState';

interface Props {
  state: SocialWizardState;
  videoTraits: SocialVideoTraits;
  onChange: (patch: Partial<SocialWizardState>) => void;
}

/** Adım 5: içerikte yazacak metin, vurgulanacak ürün, ek istekler; video formatlarında video ayarları. */
export function DetailsStep({ state, videoTraits, onChange }: Props) {
  const { t } = useI18n();
  const video = isVideoFormat(state);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('social.details.title')} body={t('social.details.body')} />

      {/* Seçimlerin özeti: kullanıcı neyin üretileceğini tek bakışta görür */}
      <ul className="flex flex-wrap gap-2">
        {state.format && <SummaryChip>{t(`social.format.options.${state.format}.title`)}</SummaryChip>}
        {state.goal && <SummaryChip>{t(`social.goal.options.${state.goal}.title`)}</SummaryChip>}
        {state.style && <SummaryChip>{t(`social.style.options.${state.style}.title`)}</SummaryChip>}
        <SummaryChip>{t('social.details.referenceCount', { count: state.references.length })}</SummaryChip>
      </ul>

      <div className="grid max-w-3xl gap-5">
        <Field
          label={t('social.details.headline')}
          optional={t('common.optional')}
          htmlFor="social-headline"
          hint={
            <span className="flex justify-between gap-3">
              <span>{video ? t('social.details.headlineHintVideo') : t('social.details.headlineHint')}</span>
              <span className="shrink-0 font-mono">
                {state.headline.length}/{SOCIAL_HEADLINE_MAX}
              </span>
            </span>
          }
        >
          <Input
            id="social-headline"
            value={state.headline}
            maxLength={SOCIAL_HEADLINE_MAX}
            onChange={(e) => onChange({ headline: e.target.value })}
            placeholder={t('social.details.headlinePlaceholder')}
          />
        </Field>
        <Field label={t('social.details.highlight')} optional={t('common.optional')} htmlFor="social-highlight" hint={t('social.details.highlightHint')}>
          <Input
            id="social-highlight"
            value={state.highlight}
            maxLength={SOCIAL_HIGHLIGHT_MAX}
            onChange={(e) => onChange({ highlight: e.target.value })}
            placeholder={t('social.details.highlightPlaceholder')}
          />
        </Field>
        <Field label={t('social.details.extra')} optional={t('common.optional')} htmlFor="social-extra">
          <Textarea
            id="social-extra"
            rows={3}
            value={state.extra}
            maxLength={SOCIAL_EXTRA_MAX}
            onChange={(e) => onChange({ extra: e.target.value })}
            placeholder={t('social.details.extraPlaceholder')}
          />
        </Field>
      </div>

      {video && (
        <section className="flex max-w-3xl flex-col gap-5 rounded-lg bg-surface p-4 sm:p-5">
          <h2 className="flex items-center gap-2 font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">
            <Film className="size-3.5" />
            {t('social.details.videoTitle')}
          </h2>

          {state.format === 'ad_video' && (
            <Field label={t('social.details.adRatio')}>
              <Segmented
                options={SOCIAL_AD_RATIOS.map((ratio) => ({ value: ratio, label: t(`social.details.adRatios.${ratio === '9:16' ? 'vertical' : ratio === '1:1' ? 'square' : 'wide'}`) }))}
                value={state.adRatio}
                onChange={(adRatio) => onChange({ adRatio })}
              />
            </Field>
          )}

          <Field label={t('social.details.duration')}>
            <Segmented
              mono
              options={VIDEO_DURATIONS.map((d) => ({ value: d, label: t('generation.seconds', { count: d }) }))}
              value={state.durationSec}
              onChange={(durationSec) => onChange({ durationSec })}
            />
          </Field>

          <Field label={t('social.details.camera')}>
            <Segmented
              options={SOCIAL_CAMERA_MOVES.map((camera) => ({ value: camera, label: t(`social.details.cameras.${camera}`) }))}
              value={state.camera}
              onChange={(camera) => onChange({ camera })}
            />
          </Field>

          {videoTraits.audio ? (
            <Field label={t('social.details.music')}>
              <Segmented
                options={SOCIAL_MUSIC.map((music) => ({ value: music, label: t(`social.details.musics.${music}`) }))}
                value={state.music}
                onChange={(music) => onChange({ music })}
              />
            </Field>
          ) : (
            // Varsayılan video modeli ses üretmiyor ve sunucuda ayrı ses modeli tanımlı değil.
            <p className="text-sm text-ink-muted">{t('campaignWizard.format.noAudio')}</p>
          )}

          {videoTraits.fromImage && (
            <p className="flex items-start gap-1.5 text-xs text-ink-muted">
              <Info className="mt-px size-3.5 shrink-0" />
              {t('social.details.chainHint')}
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function SummaryChip({ children }: { children: ReactNode }) {
  return <li className="rounded-sm bg-surface px-3 py-1.5 text-sm text-ink-muted">{children}</li>;
}

function Segmented<T extends string | number>(props: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {props.options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
          className={cn(
            'rounded-sm px-4 py-2 text-sm ring-1 transition',
            props.mono && 'font-mono',
            props.value === value ? 'bg-ink text-white ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/30',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
