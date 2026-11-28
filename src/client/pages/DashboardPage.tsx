import { FolderPlus, KeyRound, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { Card, Container, EmptyState, ErrorText, PageHeader, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { formatDate } from '../lib/format';
import { useProjects } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function DashboardPage() {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const { data: projects, isLoading, error } = useProjects();

  const newProjectLink = (
    <Link to="/app/projects/new" className={buttonClass('primary')}>
      <Plus className="size-4" />
      {t('dashboard.newProject')}
    </Link>
  );

  return (
    <Container className="py-12">
      <PageHeader title={t('dashboard.title')} subtitle={t('dashboard.subtitle')} actions={newProjectLink} />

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
              <Card className="flex h-full flex-col gap-4 p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                <div className="flex items-center gap-3">
                  {project.restaurantLogoUrl ? (
                    <img src={project.restaurantLogoUrl} alt="" className="size-12 rounded-xl object-cover ring-1 ring-ink/8" />
                  ) : (
                    <div className="grid size-12 place-items-center rounded-xl bg-ink font-bold text-white">{project.restaurantName[0]}</div>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate font-bold group-hover:text-brand">{project.name}</h2>
                    <p className="truncate text-sm text-ink-muted">{project.restaurantName}</p>
                  </div>
                </div>
                <div className="mt-auto flex items-center justify-between text-xs text-ink-muted">
                  <span>{t('dashboard.productCount', { count: project.productCount })}</span>
                  <span className="flex items-center gap-1 font-mono">
                    <KeyRound className="size-3" />
                    {project.feastApiKeyHint}
                  </span>
                  <span>{formatDate(project.updatedAt, locale)}</span>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}
