import { FEAST_CAMPAIGN_DESCRIPTION_MAX, FEAST_CAMPAIGN_TITLE_MAX } from '../../../shared/feast';
import { useI18n } from '../../i18n';
import { Field, Input, Textarea } from '../ui';
import { CAMPAIGN_OFFER_MAX } from './campaignState';
import { CAMPAIGN_IDEAS, detailsError, type CampaignIdea, type CampaignWizardState } from './campaignState';
import { QuickAction } from './QuickAction';
import { StepHeading } from './StepHeading';

interface Props {
  state: CampaignWizardState;
  onChange: (patch: Partial<CampaignWizardState>) => void;
}

/** Kampanya sihirbazı adım 1: ne kampanyası, ne zaman. Hazır fikirler başlık ve açıklamayı doldurur. */
export function CampaignDetailsStep({ state, onChange }: Props) {
  const { t } = useI18n();
  const error = detailsError(state);

  const pickIdea = (idea: CampaignIdea) =>
    onChange({
      idea,
      title: t(`campaignWizard.ideas.${idea}.title`),
      description: t(`campaignWizard.ideas.${idea}.description`),
    });

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('campaignWizard.details.title')} body={t('campaignWizard.details.body')} />

      <div className="flex flex-col gap-2">
        <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('campaignWizard.details.ideas')}</p>
        <div className="flex flex-wrap gap-2">
          {CAMPAIGN_IDEAS.map((idea) => (
            <QuickAction key={idea} active={state.idea === idea} onClick={() => pickIdea(idea)}>
              {t(`campaignWizard.ideas.${idea}.label`)}
            </QuickAction>
          ))}
        </div>
      </div>

      <div className="grid max-w-3xl gap-4 sm:grid-cols-2">
        <Field label={t('campaignWizard.details.campaignTitle')} htmlFor="cw-title" className="sm:col-span-2">
          <Input
            id="cw-title"
            value={state.title}
            maxLength={FEAST_CAMPAIGN_TITLE_MAX}
            onChange={(e) => onChange({ title: e.target.value })}
            placeholder={t('campaignWizard.details.titlePlaceholder')}
          />
        </Field>
        <Field label={t('campaignWizard.details.description')} optional={t('common.optional')} htmlFor="cw-desc" className="sm:col-span-2">
          <Textarea
            id="cw-desc"
            rows={3}
            value={state.description}
            maxLength={FEAST_CAMPAIGN_DESCRIPTION_MAX}
            onChange={(e) => onChange({ description: e.target.value })}
            placeholder={t('campaignWizard.details.descriptionPlaceholder')}
          />
        </Field>
        <Field
          label={t('campaignWizard.details.offer')}
          optional={t('common.optional')}
          htmlFor="cw-offer"
          hint={t('campaignWizard.details.offerHint')}
          className="sm:col-span-2"
        >
          <Input
            id="cw-offer"
            value={state.offer}
            maxLength={CAMPAIGN_OFFER_MAX}
            onChange={(e) => onChange({ offer: e.target.value })}
            placeholder={t('campaignWizard.details.offerPlaceholder')}
          />
        </Field>
        <Field label={t('campaignWizard.details.startsAt')} htmlFor="cw-start" hint={t('campaignWizard.details.datesHint')}>
          <Input id="cw-start" type="date" value={state.startsAt} onChange={(e) => onChange({ startsAt: e.target.value })} />
        </Field>
        <Field label={t('campaignWizard.details.endsAt')} htmlFor="cw-end">
          <Input
            id="cw-end"
            type="date"
            min={state.startsAt || undefined}
            value={state.endsAt}
            onChange={(e) => onChange({ endsAt: e.target.value })}
          />
        </Field>
      </div>
      {error === 'endBeforeStart' && <p className="text-sm text-brand-text">{t('campaignWizard.details.endBeforeStart')}</p>}
    </div>
  );
}
