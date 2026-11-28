import { Clock, KeyRound, MapPin, RefreshCw, Trash2 } from 'lucide-react';
import type { ProjectDetailDTO } from '../../../shared/types';
import { WEEK_DAYS } from '../../../shared/feast';
import { useI18n } from '../../i18n';
import { formatDateTime } from '../../lib/format';
import { Badge, Button, Card, Leader, cn } from '../ui';

interface RestaurantHeaderProps {
  project: ProjectDetailDTO;
  onSync: () => void;
  syncing: boolean;
  onDelete: () => void;
}

export function RestaurantHeader({ project, onSync, syncing, onDelete }: RestaurantHeaderProps) {
  const { t, locale } = useI18n();
  const { restaurant } = project;
  const hours = WEEK_DAYS.map((day) => restaurant.openingHours.find((h) => h.day === day));
  const themeColors = [restaurant.menuTheme.primaryColor, restaurant.menuTheme.secondaryColor].filter(Boolean) as string[];

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-6 bg-night p-6 text-white sm:flex-row sm:items-center">
        <div className="flex items-center gap-4">
          {restaurant.logoUrl ? (
            <img src={restaurant.logoUrl} alt="" className="size-16 rounded-2xl bg-white object-cover ring-4 ring-white/10" />
          ) : (
            <div className="grid size-16 place-items-center rounded-2xl bg-brand font-mono text-2xl font-medium text-ink">{restaurant.name[0]}</div>
          )}
          <div>
            <p className="font-mono text-xs text-night-muted">{project.name}</p>
            <h1 className="text-3xl font-medium tracking-[-0.04em] sm:text-4xl">{restaurant.name}</h1>
            {restaurant.cuisine && <p className="text-sm text-night-muted">{restaurant.cuisine}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="primary" size="sm" icon={<RefreshCw className="size-3.5" />} loading={syncing} onClick={onSync}>
            {t('project.sync')}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-white/60 hover:bg-white/10 hover:text-white"
            icon={<Trash2 className="size-3.5" />}
            onClick={onDelete}
          >
            {t('project.deleteProject')}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 p-6 text-sm md:grid-cols-3">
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
          <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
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
    </Card>
  );
}
