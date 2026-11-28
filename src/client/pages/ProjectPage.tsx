import { useMutation } from '@tanstack/react-query';
import { ImageIcon, Megaphone } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import type { ProjectDetailDTO } from '../../shared/types';
import { CampaignsTab } from '../components/project/CampaignsTab';
import { ProductsTab } from '../components/project/ProductsTab';
import { RestaurantHeader } from '../components/project/RestaurantHeader';
import { Container, ErrorText, PageLoader, cn } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

type Tab = 'products' | 'campaigns';

export function ProjectPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'campaigns' ? 'campaigns' : 'products';
  const { data: project, isLoading, error } = useProject(id);

  const sync = useMutation({
    mutationFn: () => api<{ project: ProjectDetailDTO }>(`/projects/${id}/sync`, { method: 'POST' }),
    onSuccess: ({ project: updated }) => queryClient.setQueryData(queryKeys.project(id), updated),
  });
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

  const { primaryColor, secondaryColor } = project.restaurant.menuTheme;
  const restaurantSwatch: [string, string] | undefined =
    primaryColor && secondaryColor ? [primaryColor, secondaryColor] : undefined;

  const tabs: Array<{ id: Tab; label: string; icon: typeof ImageIcon }> = [
    { id: 'products', label: t('project.tabProducts'), icon: ImageIcon },
    { id: 'campaigns', label: t('project.tabCampaigns'), icon: Megaphone },
  ];

  return (
    <Container className="flex flex-col gap-6 py-8">
      <RestaurantHeader
        project={project}
        onSync={() => sync.mutate()}
        syncing={sync.isPending}
        onDelete={() => window.confirm(t('project.deleteConfirm')) && remove.mutate()}
      />
      {(sync.error || remove.error) && <ErrorText>{errorText(sync.error ?? remove.error)}</ErrorText>}

      <div role="tablist" className="flex gap-1 border-b border-ink/10">
        {tabs.map(({ id: tabId, label, icon: Icon }) => (
          <button
            key={tabId}
            role="tab"
            type="button"
            aria-selected={tab === tabId}
            onClick={() => setParams(tabId === 'products' ? {} : { tab: tabId }, { replace: true })}
            className={cn(
              '-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors',
              tab === tabId ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink',
            )}
          >
            <Icon className="size-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'products' ? (
        <ProductsTab project={project} restaurantSwatch={restaurantSwatch} />
      ) : (
        <CampaignsTab project={project} restaurantSwatch={restaurantSwatch} />
      )}
    </Container>
  );
}
