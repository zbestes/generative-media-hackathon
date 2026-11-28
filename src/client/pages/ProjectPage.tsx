import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { ContentPanel, ContentPanelRail, type LibraryTab } from '../components/library/ContentPanel';
import { CampaignsTab } from '../components/project/CampaignsTab';
import { ProductsTab } from '../components/project/ProductsTab';
import { RestaurantHeader } from '../components/project/RestaurantHeader';
import { WizardEntry } from '../components/wizard/WizardEntry';
import { Container, ErrorText, PageLoader, buttonClass, cn } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { syncProjectWithFeast } from '../lib/feastSync';
import { PROJECT_SECTIONS, type ProjectSection } from '../lib/projectSections';
import { queryClient, queryKeys, useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

const PANEL_KEY = 'fl_library_open';

function readPanelPref(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) !== '0';
  } catch {
    return true;
  }
}

/** Bir projenin tek bir işine (menü görselleri, kampanyalar…) ait editör sayfası. */
export function ProjectPage({ section }: { section: ProjectSection }) {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: project, isLoading, error } = useProject(id);

  const [panelOpen, setPanelOpenState] = useState(readPanelPref);
  const [libraryTab, setLibraryTab] = useState<LibraryTab>('menu');

  const setPanelOpen = (open: boolean) => {
    setPanelOpenState(open);
    try {
      localStorage.setItem(PANEL_KEY, open ? '1' : '0');
    } catch {
      // yoksay
    }
  };

  const sync = useMutation({ mutationFn: () => syncProjectWithFeast(id) });
  const { mutate: runSync } = sync;

  // Menü görseli sayfasına her girişte feast'teki güncel menüyle başla (silinen/eklenen ürünler, yeni fotoğraflar).
  useEffect(() => {
    if (section === 'menu') runSync();
  }, [id, section, runSync]);
  const remove = useMutation({
    mutationFn: () => api(`/projects/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: queryKeys.project(id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects, exact: true });
      navigate('/app');
    },
  });

  if (isLoading) return <PageLoader />;
  if (error || !project) {
    return (
      <Container className="py-12">
        <ErrorText>{errorText(error)}</ErrorText>
      </Container>
    );
  }

  const sectionDef = PROJECT_SECTIONS.find((s) => s.id === section) ?? PROJECT_SECTIONS[0];

  const headerProps = {
    project,
    onSync: () => sync.mutate(),
    syncing: sync.isPending,
    onDelete: () => {
      if (window.confirm(t('project.deleteConfirm'))) remove.mutate();
    },
  };

  return (
    // Kütüphane bağlamı ve içerik merkezi (mobilde de) ProjectShell'den gelir.
    <div className="mx-auto w-full max-w-[1600px] px-4 py-6 sm:px-6">
      <div className={cn('grid gap-6', panelOpen ? 'lg:grid-cols-[320px_minmax(0,1fr)]' : 'lg:grid-cols-[84px_minmax(0,1fr)]')}>
        {/* Kenar çubuğu (masaüstü): restoran kartı + içerik paneli, aynı genişlikte */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 flex h-[calc(100vh-6rem)] flex-col gap-4">
            <RestaurantHeader {...headerProps} compact={!panelOpen} className="shrink-0" />
            {panelOpen ? (
              <ContentPanel
                project={project}
                tab={libraryTab}
                onTabChange={setLibraryTab}
                onCollapse={() => setPanelOpen(false)}
                className="flex-1"
              />
            ) : (
              <ContentPanelRail
                onOpen={(next) => {
                  setLibraryTab(next);
                  setPanelOpen(true);
                }}
              />
            )}
          </div>
        </aside>

        {/* Çalışma alanı — en üstten başlar */}
        <div className="flex min-w-0 flex-col gap-6">
          <RestaurantHeader {...headerProps} className="lg:hidden" />
          {(sync.error || remove.error) && <ErrorText>{errorText(sync.error ?? remove.error)}</ErrorText>}

          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/app/projects/${project.id}`} className={buttonClass('ghost', 'sm')}>
              <ArrowLeft className="size-4" />
              {t('project.backHome')}
            </Link>
            <h1 className="flex items-center gap-2 text-xl font-medium tracking-[-0.03em] sm:text-2xl">
              <sectionDef.icon className="size-5 text-brand" />
              {t(sectionDef.title)}
            </h1>
          </div>

          {/* Hiç bilmeyenler için adım adım akış; altındaki stüdyo ileri kullanıcılar içindir. */}
          <WizardEntry projectId={project.id} kind={section === 'campaigns' ? 'campaign' : 'menu'} />

          {section === 'campaigns' ? (
            <CampaignsTab project={project} />
          ) : (
            <ProductsTab project={project} />
          )}
        </div>
      </div>
    </div>
  );
}
