import type { ReactNode } from 'react';
import {
  BRANDING_COLOR_PREFERENCES,
  BRANDING_EXTRA_MAX,
  BRANDING_LOGO_PLACEMENTS,
  BRANDING_PATTERNS,
  BRANDING_TEXT_MAX,
  brandingQuestions,
  defaultBrandingAnswers,
} from '../../../shared/branding';
import { useI18n, type TKey } from '../../i18n';
import { Field, Input, Textarea } from '../ui';
import { Segmented } from '../wizard/Segmented';
import { StepHeading } from '../wizard/StepHeading';
import { hasLogoReference, type BrandingWizardState } from './brandingState';

interface Props {
  state: BrandingWizardState;
  onChange: (patch: Partial<BrandingWizardState>) => void;
}

/**
 * Adım 4: seçilen ürüne göre değişen sorular (bardakta boyut ve malzeme, logoda tipografi ve karakter...)
 * ve ortak tercihler (renk, yazılar, logo yerleşimi, desen). Logo tasarımında yazı/yerleşim/desen sorulmaz.
 */
export function CustomizeStep({ state, onChange }: Props) {
  const { t } = useI18n();
  if (!state.item) return null;
  const item = state.item;
  const isLogo = item === 'logo';
  const questions = Object.entries(brandingQuestions(item));
  const answers = { ...defaultBrandingAnswers(item), ...state.answers };
  const choice = (id: string) => t(`branding.choices.${id}` as TKey);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={t('branding.customize.title')}
        body={t('branding.customize.body', {
          item: item === 'other' ? state.otherItem.trim() : t(`branding.item.options.${item}.title`),
        })}
      />

      <div className="flex max-w-3xl flex-col gap-5">
        {questions.length > 0 && (
          <Section title={t('branding.customize.itemSection')}>
            {questions.map(([question, options]) => (
              <Field key={question} label={t(`branding.questions.${question}` as TKey)}>
                <Segmented
                  options={options.map((option) => ({ value: option, label: choice(option) }))}
                  value={answers[question]}
                  onChange={(value) => onChange({ answers: { ...answers, [question]: value } })}
                />
              </Field>
            ))}
          </Section>
        )}

        {isLogo && hasLogoReference(state) && (
          <label className="flex cursor-pointer items-start gap-3 rounded-lg bg-surface p-4 text-sm select-none">
            <input
              type="checkbox"
              className="mt-0.5 size-4 rounded accent-brand"
              checked={state.redesignLogo}
              onChange={(e) => onChange({ redesignLogo: e.target.checked })}
            />
            <span>
              <span className="block font-semibold">{t('branding.customize.redesignLogo')}</span>
              <span className="block text-ink-muted">{t('branding.customize.redesignLogoHint')}</span>
            </span>
          </label>
        )}

        <Section title={t('branding.customize.lookSection')}>
          <Field label={t('branding.questions.colorPreference')}>
            <Segmented
              options={BRANDING_COLOR_PREFERENCES.map((value) => ({ value, label: choice(value) }))}
              value={state.colorPreference}
              onChange={(colorPreference) => onChange({ colorPreference })}
            />
          </Field>
          {!isLogo && (
            <>
              <Field label={t('branding.questions.logoPlacement')}>
                <Segmented
                  options={BRANDING_LOGO_PLACEMENTS.map((value) => ({ value, label: choice(value) }))}
                  value={state.logoPlacement}
                  onChange={(logoPlacement) => onChange({ logoPlacement })}
                />
              </Field>
              <Field label={t('branding.questions.pattern')}>
                <Segmented
                  options={BRANDING_PATTERNS.map((value) => ({ value, label: choice(value) }))}
                  value={state.pattern}
                  onChange={(pattern) => onChange({ pattern })}
                />
              </Field>
            </>
          )}
        </Section>

        {!isLogo && (
          <Field
            label={t('branding.customize.texts')}
            optional={t('common.optional')}
            htmlFor="brand-texts"
            hint={
              <span className="flex justify-between gap-3">
                <span>{t('branding.customize.textsHint')}</span>
                <span className="shrink-0 font-mono">
                  {state.texts.length}/{BRANDING_TEXT_MAX}
                </span>
              </span>
            }
          >
            <Input
              id="brand-texts"
              value={state.texts}
              maxLength={BRANDING_TEXT_MAX}
              onChange={(e) => onChange({ texts: e.target.value })}
              placeholder={t('branding.customize.textsPlaceholder')}
            />
          </Field>
        )}

        <Field label={t('branding.customize.extra')} optional={t('common.optional')} htmlFor="brand-extra">
          <Textarea
            id="brand-extra"
            rows={3}
            value={state.extra}
            maxLength={BRANDING_EXTRA_MAX}
            onChange={(e) => onChange({ extra: e.target.value })}
            placeholder={isLogo ? t('branding.customize.extraPlaceholderLogo') : t('branding.customize.extraPlaceholder')}
          />
        </Field>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5 rounded-lg bg-surface p-4 sm:p-5">
      <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{title}</h2>
      {children}
    </section>
  );
}
