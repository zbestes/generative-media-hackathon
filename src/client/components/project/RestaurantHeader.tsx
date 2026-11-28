import { ChevronDown, Clock, CircleDollarSign, KeyRound, MapPin, RefreshCw, Trash2 } from 'lucide-react';
import type { ProjectDetailDTO } from '../../../shared/types';
import { WEEK_DAYS } from '../../../shared/feast';
import { useI18n } from '../../i18n';
import { formatDateTime, formatUsd } from '../../lib/format';
import { Badge, Button, Card, Leader, cn } from '../ui';

interface RestaurantHeaderProps {
  project: ProjectDetailDTO;
  onSync: () => void;
  syncing: boolean;
  onDelete: () => void;
  /** İçerik paneli daraltıldığında yalnızca logo görünür. */
  compact?: boolean;
  className?: string;
}

function RestaurantLogo({ project, className }: { project: ProjectDetailDTO; className?: string }) {
  const { restaurant } = project;
  return restaurant.logoUrl ? (
    <img src={restaurant.logoUrl} alt="" className={cn('shrink-0 rounded-xl bg-white object-cover ring-2 ring-white/10', className)} />
  ) : (
    <div className={cn('grid shrink-0 place-items-center rounded-xl bg-brand font-mono text-xl font-medium text-ink', className)}>
      {restaurant.name[0]}
    </div>
  );
}

/** Projenin fal harcaması (billing-events ile doğrulanmış tutar). */
function FalSpend({ spend }: { spend: ProjectDetailDTO['falSpend'] }) {
  const { t, locale } = useI18n();
  const note =
    spend.tracking === 'mock'
      ? t('project.spendMock')
      : spend.tracking === 'unauthorized'
        ? t('project.spendUnauthorized')
        : spend.pendingRequests > 0
          ? t('project.spendPending', { count: spend.pendingRequests })
          : null;
  return (
    <div className="border-t border-white/10 pt-3 text-xs" title={t('project.spendHint')}>
      <p className="flex items-baseline gap-2">
        <CircleDollarSign className="size-3.5 shrink-0 self-center text-brand" />
        <span className="text-night-muted">{t('project.spend')}</span>
        <span className="ml-auto font-mono text-sm text-white tabular-nums">{formatUsd(spend.totalUsd, locale)}</span>
      </p>
      {note && <p className="mt-1 text-[11px] text-night-muted">{note}</p>}
    </div>
  );
}

/** Editör sayfalarında içerik panelinin üstünde duran restoran kartı. */
export function RestaurantHeader({ project, onSync, syncing, onDelete, compact, className }: RestaurantHeaderProps) {
  const { t, locale } = useI18n();
  const { restaurant } = project;
  const hours = WEEK_DAYS.map((day) => restaurant.openingHours.find((h) => h.day === day));
  const themeColors = [restaurant.menuTheme.primaryColor, restaurant.menuTheme.secondaryColor].filter(Boolean) as string[];

  if (compact) {
    return (
      <Card className={cn('grid place-items-center bg-night p-3 ring-0', className)}>
        <span title={restaurant.name}>
          <RestaurantLogo project={project} className="size-12" />
        </span>
      </Card>
    );
  }

  return (
    <Card className={cn('overflow-hidden', className)}>
      <div className="flex flex-col gap-4 bg-night p-4 text-white">
        <div className="flex items-center gap-3">
          <RestaurantLogo project={project} className="size-12" />
          <div className="min-w-0">
            <p className="truncate font-mono text-[11px] text-night-muted">{project.name}</p>
            <p className="truncate text-xl font-medium tracking-[-0.03em]">{restaurant.name}</p>
            {restaurant.cuisine && <p className="truncate text-xs text-night-muted">{restaurant.cuisine}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            className="flex-1"
            icon={<RefreshCw className="size-3.5" />}
            loading={syncing}
            onClick={onSync}
          >
            {t('project.sync')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-white/60 hover:bg-white/10 hover:text-white"
            icon={<Trash2 className="size-3.5" />}
            onClick={onDelete}
            aria-label={t('project.deleteProject')}
            title={t('project.deleteProject')}
          />
        </div>
        <FalSpend spend={project.falSpend} />
      </div>

      <details className="group text-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold select-none hover:bg-surface [&::-webkit-details-marker]:hidden">
          {t('project.details')}
          <ChevronDown className="size-4 text-ink-muted transition-transform group-open:rotate-180" />
        </summary>

        <div className="max-h-[40vh] space-y-5 overflow-y-auto border-t border-ink/8 p-4">
          <div className="space-y-2">
            {restaurant.address && (
              <p className="flex gap-2 text-ink-muted">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brand" />
                {restaurant.address}
              </p>
            )}
            <p className="flex items-center gap-2 text-ink-muted">
              <KeyRound className="size-4 shrink-0 text-brand" />
              {t('project.apiKey')}: <code className="font-mono text-ink">{project.feastApiKeyHint}</code>
            </p>
            <p className="text-xs text-ink/40">{t('project.lastSynced', { date: formatDateTime(project.lastSyncedAt, locale) })}</p>
          </div>

          <div>
            <p className="mb-2 flex items-center gap-2 font-semibold">
              <Clock className="size-4 text-brand" />
              {t('project.hours')}
            </p>
            <ul className="space-y-0.5 text-xs">
              {hours.map((h, i) => (
                <li key={WEEK_DAYS[i]} className="flex items-baseline gap-2">
                  <span className="text-ink-muted">{t(`days.${WEEK_DAYS[i]}`)}</span>
                  <Leader />
                  <span className={cn('font-mono tabular-nums', (!h || h.closed) && 'text-brand-text')}>
                    {!h || h.closed ? t('project.closed') : `${h.open}–${h.close}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="mb-2 font-semibold">{t('project.menuTheme')}</p>
            <div className="flex flex-wrap items-center gap-2">
              {themeColors.map((color) => (
                <span key={color} className="flex items-center gap-1.5 rounded-full bg-surface py-1 pr-2.5 pl-1 text-xs ring-1 ring-ink/8">
                  <span className="size-4 rounded-full ring-1 ring-ink/10" style={{ background: color }} />
                  <code className="font-mono">{color}</code>
                </span>
              ))}
              {restaurant.menuTheme.fontFamily && <Badge>{restaurant.menuTheme.fontFamily}</Badge>}
            </div>
            {restaurant.menuTheme.style && <p className="mt-2 text-xs text-ink-muted">{restaurant.menuTheme.style}</p>}
          </div>
        </div>
      </details>
    </Card>
  );
}
