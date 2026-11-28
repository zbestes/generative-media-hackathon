import { ArrowLeft, ArrowRight, Share2 } from 'lucide-react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { PROJECT_SECTIONS, projectSectionPath } from '../lib/projectSections';
import { useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

/** Projeye girişte "bugün ne yapmak istiyorsun?" seçimi; her iş kendi sayfasında açılır. */
export function ProjectHomePage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const [params] = useSearchParams();
  const { data: project, isLoading, error } = useProject(id);

  // Eski `?tab=campaigns` bağlantıları kampanya sayfasına gitsin.
  if (params.get('tab') === 'campaigns') return <Navigate to={projectSectionPath(id, 'campaigns')} replace />;

  if (isLoading) return <PageLoader />;
  if (error || !project) {
    return (
      <Container className="py-12">
        <ErrorText>{errorText(error)}</ErrorText>
      </Container>
    );
  }

  return (
    <Container className="flex max-w-[960px] flex-col gap-10 py-10 sm:py-16">
      <Link to="/app" className={buttonClass('ghost', 'sm', 'self-start')}>
        <ArrowLeft className="size-4" />
        {t('project.backToProjects')}
      </Link>

      <header className="flex flex-col gap-3">
        <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{project.restaurant.name}</p>
        <h1 className="text-4xl font-medium tracking-[-0.04em] sm:text-5xl">{t('project.homeTitle')}</h1>
        <p className="max-w-xl text-ink-muted">{t('project.homeSubtitle')}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {PROJECT_SECTIONS.map(({ id: section, icon: Icon, title, body }) => (
          <Link key={section} to={projectSectionPath(project.id, section)} className="group">
            <article className="flex h-full flex-col gap-6 rounded-lg bg-surface p-6 ring-1 ring-ink/8 transition-colors group-hover:bg-sunken sm:p-8">
              <span className="grid size-14 place-items-center rounded-full bg-brand text-ink">
                <Icon className="size-6" />
              </span>
              <div className="flex flex-col gap-2">
                <h2 className="text-2xl font-medium tracking-[-0.03em]">{t(title)}</h2>
                <p className="text-sm text-ink-muted">{t(body)}</p>
              </div>
              <span className="mt-auto flex items-center gap-2 text-sm font-semibold text-brand-text">
                {t('project.sectionOpen')}
                <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
              </span>
            </article>
          </Link>
        ))}

        {/* Sosyal medya: ürüne/kampanyaya bağlı değil, kendi sihirbazında açılır (menü/kampanya kartlarının altında, tam genişlik). */}
        <Link to={`/app/projects/${project.id}/social`} className="group sm:col-span-2">
          <article className="flex h-full flex-col gap-6 rounded-lg bg-surface p-6 ring-1 ring-ink/8 transition-colors group-hover:bg-sunken sm:flex-row sm:items-center sm:p-8">
            <span className="grid size-14 shrink-0 place-items-center rounded-full bg-brand text-ink">
              <Share2 className="size-6" />
            </span>
            <div className="flex flex-1 flex-col gap-2">
              <h2 className="text-2xl font-medium tracking-[-0.03em]">{t('project.sectionSocialTitle')}</h2>
              <p className="text-sm text-ink-muted">{t('project.sectionSocialBody')}</p>
            </div>
            <span className="flex items-center gap-2 text-sm font-semibold text-brand-text sm:self-end">
              {t('project.sectionOpen')}
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
            </span>
          </article>
        </Link>
      </div>
    </Container>
  );
}
