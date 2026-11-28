import { Outlet, useParams } from 'react-router';
import { ContentHub } from '../components/hub/ContentHub';
import { LibraryProvider } from '../components/library/LibraryContext';
import { useProject } from '../lib/queries';

/**
 * Bir projenin tüm sayfalarını (ana sayfa, menü, kampanyalar, sihirbazlar) sarar:
 * içerik kütüphanesi bağlamı ve içerik merkezi her sayfada aynıdır, sayfa geçişlerinde kapanmaz.
 */
export function ProjectShell() {
  const { id = '' } = useParams();
  const { data: project } = useProject(id);

  return (
    <LibraryProvider projectId={id}>
      <Outlet />
      {project && <ContentHub project={project} />}
    </LibraryProvider>
  );
}
