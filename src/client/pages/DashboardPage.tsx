import { FolderPlus, KeyRound, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Container, EmptyState, ErrorText, Leader, PageHeader, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { formatDate } from '../lib/format';
import { useHealth, useMe, useProjects } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function DashboardPage() {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const { data: projects, isLoading, error } = useProjects();
  const { data: user } = useMe();
  const { data: health } = useHealth();
  // Live modda üretim, kullanıcının kendi fal anahtarı olmadan yapılamaz.
  const needsFalKey = health?.falMode === 'live' && user && !user.falApiKeyHint;

  const newProjectLink = (
    <Link to="/app/projects/new" className={buttonClass('primary')}>
      <Plus className="size-4" />
      {t('dashboard.newProject')}
    </Link>
  );

  return (
    <Container className="py-12">
      <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} actions={newProjectLink} />

      {needsFalKey && (
        <div className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg bg-brand-soft px-4 py-3 text-sm text-brand-text">
          <KeyRound className="size-4 shrink-0" />
          <p className="min-w-0 flex-1">{t('dashboard.falKeyMissing')}</p>
          <Link to="/app/account" className={buttonClass('dark', 'sm')}>
            {t('dashboard.falKeyAction')}
          </Link>
        </div>
      )}

      {isLoading ? (
        <PageLoader />
      ) : error ? (
        <ErrorText>{errorText(error)}</ErrorText>
      ) : !projects?.length ? (
        <EmptyState icon={<FolderPlus className="size-5" />} title={t('dashboard.empty')} body={t('dashboard.emptyHint')} action={newProjectLink} />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.map((project) => (
            <Link key={project.id} to={`/app/projects/${project.id}`} className="group">
              <article className="flex h-full flex-col gap-4 rounded-lg bg-surface p-5 transition-colors group-hover:bg-sunken">
                <div className="flex items-center gap-3">
                  {project.restaurantLogoUrl ? (
                    <img src={project.restaurantLogoUrl} alt="" className="size-12 rounded-xl object-cover ring-1 ring-ink/8" />
                  ) : (
                    <div className="grid size-12 place-items-center rounded-xl bg-ink font-bold text-white">{project.restaurantName[0]}</div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-[22px] leading-tight font-medium tracking-[-0.03em]">{project.name}</h2>
                    <p className="truncate text-sm text-ink-muted">{project.restaurantName}</p>
                  </div>
                </div>
                <p className="flex items-baseline gap-2 text-sm">
                  <span className="font-semibold">{t('dashboard.productCount', { count: project.productCount })}</span>
                  <Leader />
                  <span className="font-mono text-xs text-ink-muted">{formatDate(project.updatedAt, locale)}</span>
                </p>
                <p className="mt-auto flex items-center gap-1 border-t border-dashed border-ink/30 pt-3 font-mono text-xs text-ink-muted">
                  <KeyRound className="size-3" />
                  {project.feastApiKeyHint}
                </p>
              </article>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}
