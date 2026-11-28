import { ArrowLeft, ArrowRight, PenTool, Share2, type LucideIcon } from 'lucide-react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n, type TKey } from '../i18n';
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
        <h1 className="text-[28px] leading-tight font-medium tracking-[-0.04em] sm:text-5xl">{t('project.homeTitle')}</h1>
        <p className="max-w-xl text-ink-muted">{t('project.homeSubtitle')}</p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {PROJECT_SECTIONS.map(({ id: section, icon, title, body }) => (
          <TaskCard key={section} to={projectSectionPath(project.id, section)} icon={icon} title={t(title)} body={t(body)} cta={t('project.sectionOpen')} />
        ))}
        {/* Ürüne/kampanyaya bağlı olmayan, kendi sihirbazında açılan işler (menü/kampanya kartlarının altında). */}
        {WIZARD_TASKS.map(({ path, icon, title, body }) => (
          <TaskCard key={path} to={`/app/projects/${project.id}/${path}`} icon={icon} title={t(title)} body={t(body)} cta={t('project.sectionOpen')} />
        ))}
      </div>
    </Container>
  );
}

const WIZARD_TASKS: Array<{ path: string; icon: LucideIcon; title: TKey; body: TKey }> = [
  { path: 'social', icon: Share2, title: 'project.sectionSocialTitle', body: 'project.sectionSocialBody' },
  { path: 'branding', icon: PenTool, title: 'project.sectionBrandingTitle', body: 'project.sectionBrandingBody' },
];

function TaskCard({ to, icon: Icon, title, body, cta }: { to: string; icon: LucideIcon; title: string; body: string; cta: string }) {
  return (
    <Link to={to} className="group">
      <article className="flex h-full flex-col gap-6 rounded-lg bg-surface p-6 ring-1 ring-ink/8 transition-colors group-hover:bg-sunken sm:p-8">
        <span className="grid size-14 place-items-center rounded-full bg-brand text-ink">
          <Icon className="size-6" />
        </span>
        <div className="flex flex-col gap-2">
          <h2 className="text-xl font-medium tracking-[-0.03em] sm:text-2xl">{title}</h2>
          <p className="text-sm text-ink-muted">{body}</p>
        </div>
        <span className="mt-auto flex items-center gap-2 text-sm font-semibold text-brand-text">
          {cta}
          <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
        </span>
      </article>
    </Link>
  );
}
