import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { formatDate } from '../../lib/format';
import { Plate } from '../Plate';
import { Ticket } from '../Ticket';
import { Leader } from '../ui';
import type { CampaignWizardState, VideoTraits } from './campaignState';
import { StepHeading } from './StepHeading';
import { productPhoto } from './state';

/** Kampanya sihirbazı adım 5: sipariş fişi biçiminde özet. "Oluştur" butonu alt çubukta. */
export function CampaignSummaryStep({
  state,
  dishes,
  videoTraits,
}: {
  state: CampaignWizardState;
  dishes: ProductDTO[];
  videoTraits: VideoTraits;
}) {
  const { t, locale } = useI18n();

  const outputs = [
    state.wantImage ? t('campaignWizard.format.image') : null,
    state.wantVideo
      ? `${t('campaignWizard.format.video')} · ${t('generation.seconds', { count: state.durationSec })}${state.withAudio && videoTraits.audio ? ` · ${t('generation.modelAudio')}` : ''}`
      : null,
  ].filter(Boolean) as string[];

  const rows: Array<[string, string]> = [
    [t('campaignWizard.generate.campaign'), state.title.trim()],
    [t('campaignWizard.generate.dates'), `${formatDate(state.startsAt, locale)} → ${formatDate(state.endsAt, locale)}`],
    [t('campaignWizard.generate.dishes'), dishes.length ? String(dishes.length) : '—'],
    [t('wizard.generate.style'), t(`themes.${state.themeId}.name`)],
    ...(state.offer.trim() ? ([[t('campaignWizard.details.offer'), state.offer.trim()]] as Array<[string, string]>) : []),
    ...(state.note.trim() ? ([[t('wizard.generate.note'), state.note.trim()]] as Array<[string, string]>) : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('campaignWizard.generate.title')} body={t('campaignWizard.generate.body')} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-4">
          <div className="rounded-lg bg-night p-6 text-white">
            <p className="font-mono text-xs tracking-[0.08em] text-night-muted uppercase">{t('campaignWizard.generate.campaign')}</p>
            <p className="mt-1 text-2xl font-medium tracking-[-0.03em]">{state.title.trim()}</p>
            {state.description.trim() && <p className="mt-2 max-w-xl text-sm text-night-muted">{state.description.trim()}</p>}
          </div>
          {dishes.length > 0 && (
            <ul className="flex flex-wrap gap-3">
              {dishes.map((dish) => (
                <li key={dish.id} className="flex w-20 flex-col items-center gap-1.5 text-center">
                  <Plate src={productPhoto(dish)?.url} alt={dish.name} className="size-16" />
                  <span className="line-clamp-2 text-xs leading-tight">{dish.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Ticket title={t('wizard.generate.ticket')} className="h-fit bg-surface">
          {rows.map(([label, value]) => (
            <span key={label} className="flex items-baseline gap-2">
              <span className="text-ink-muted">{label}</span>
              <Leader />
              <span className="max-w-[60%] truncate text-right">{value}</span>
            </span>
          ))}
          <span className="mt-2 flex flex-col gap-0.5 border-t border-dashed border-ink/30 pt-2">
            <span className="font-semibold">{t('campaignWizard.generate.outputs')}</span>
            {outputs.map((o) => (
              <span key={o}>— {o}</span>
            ))}
          </span>
        </Ticket>
      </div>
    </div>
  );
}
