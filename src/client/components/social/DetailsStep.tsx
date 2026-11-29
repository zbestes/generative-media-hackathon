import type { ReactNode } from 'react';
import { Film, Info } from 'lucide-react';
import { VIDEO_DURATIONS } from '../../../shared/schemas';
import {
  SOCIAL_ANIMATIONS,
  SOCIAL_END_CARDS,
  SOCIAL_END_CARD_TEXT_MAX,
  SOCIAL_CASTS,
  SOCIAL_EDITS,
  SOCIAL_AD_RATIOS,
  SOCIAL_CAMERA_MOVES,
  SOCIAL_EXTRA_MAX,
  SOCIAL_HEADLINE_MAX,
  SOCIAL_HIGHLIGHT_MAX,
  SOCIAL_MUSIC,
} from '../../../shared/social';
import { useI18n } from '../../i18n';
import { Field, Input, Textarea } from '../ui';
import { Segmented } from '../wizard/Segmented';
import { StepHeading } from '../wizard/StepHeading';
import { isVideoFormat, type SocialVideoTraits, type SocialWizardState } from './socialState';

interface Props {
  state: SocialWizardState;
  videoTraits: SocialVideoTraits;
  onChange: (patch: Partial<SocialWizardState>) => void;
  /** feast'teki restoran adı: bitiş kartı seçeneğinde gösterilir */
  restaurantName: string;
}

/** Adım 5: içerikte yazacak metin, vurgulanacak ürün, ek istekler; video formatlarında video ayarları. */
export function DetailsStep({ state, videoTraits, onChange, restaurantName }: Props) {
  const { t } = useI18n();
  const video = isVideoFormat(state);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('social.details.title')} body={t('social.details.body')} />

      {/* Seçimlerin özeti: kullanıcı neyin üretileceğini tek bakışta görür */}
      <ul className="flex flex-wrap gap-2">
        {state.format && <SummaryChip>{t(`social.format.options.${state.format}.title`)}</SummaryChip>}
        {state.goal && <SummaryChip>{t(`social.goal.options.${state.goal}.title`)}</SummaryChip>}
        {state.goal === 'special_day' && state.occasion && state.occasion !== 'other' && (
          <SummaryChip>{t(`social.goal.occasions.${state.occasion}`)}</SummaryChip>
        )}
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
              <span>
                {!video ? t('social.details.headlineHint') : videoTraits.fromImage ? t('social.details.headlineHintChain') : t('social.details.headlineHintVideo')}
              </span>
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

          <Field label={t('social.details.animation')} hint={state.animation !== 'real' ? t('social.details.animationHint') : undefined}>
            <Segmented
              options={SOCIAL_ANIMATIONS.map((animation) => ({ value: animation, label: t(`social.details.animations.${animation}`) }))}
              value={state.animation}
              onChange={(animation) => onChange({ animation })}
            />
          </Field>

          <Field label={t('social.details.edit')}>
            <Segmented
              options={SOCIAL_EDITS.map((edit) => ({ value: edit, label: t(`social.details.edits.${edit}`) }))}
              value={state.edit}
              onChange={(edit) => onChange({ edit })}
            />
          </Field>

          <Field
            label={t('social.details.cast')}
            hint={
              state.cast === 'food_only' && (state.edit === 'first_bite' || state.edit === 'pov_entry')
                ? t('social.details.castConflict')
                : undefined
            }
          >
            <Segmented
              options={SOCIAL_CASTS.map((cast) => ({ value: cast, label: t(`social.details.casts.${cast}`) }))}
              value={state.cast}
              onChange={(cast) => onChange({ cast })}
            />
          </Field>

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

          <label className="flex cursor-pointer items-start gap-3 text-sm select-none">
            <input
              type="checkbox"
              className="mt-0.5 size-4 rounded accent-brand"
              checked={state.slowMotion}
              onChange={(e) => onChange({ slowMotion: e.target.checked })}
            />
            <span>
              <span className="block font-semibold">{t('social.details.slowMotion')}</span>
              <span className="block text-ink-muted">{t('social.details.slowMotionHint')}</span>
            </span>
          </label>

          <Field
            label={t('social.details.endCard')}
            hint={
              state.endCard === 'logo' && !state.references.some((ref) => ref.role === 'logo' && ref.type === 'asset')
                ? t('social.details.endCardNoLogo')
                : t('social.details.endCardHint')
            }
          >
            <Segmented
              options={SOCIAL_END_CARDS.map((card) => ({
                value: card,
                label: card === 'restaurant_name' ? t('social.details.endCards.restaurant_name', { name: restaurantName }) : t(`social.details.endCards.${card}`),
              }))}
              value={state.endCard}
              onChange={(endCard) => onChange({ endCard })}
            />
            {state.endCard === 'custom' && (
              <Input
                value={state.endCardText}
                maxLength={SOCIAL_END_CARD_TEXT_MAX}
                onChange={(e) => onChange({ endCardText: e.target.value })}
                placeholder={t('social.details.endCardPlaceholder')}
                aria-label={t('social.details.endCard')}
                className="mt-2"
              />
            )}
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

          <p className="flex items-start gap-1.5 text-xs text-ink-muted">
            <Info className="mt-px size-3.5 shrink-0" />
            {videoTraits.fromImage ? t('social.details.chainHint') : t('social.details.referenceHint')}
          </p>
        </section>
      )}
    </div>
  );
}

function SummaryChip({ children }: { children: ReactNode }) {
  return <li className="rounded-sm bg-surface px-3 py-1.5 text-sm text-ink-muted">{children}</li>;
}
