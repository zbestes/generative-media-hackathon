import { ImageIcon, Megaphone, type LucideIcon } from 'lucide-react';
import type { TKey } from '../i18n';

/**
 * Projenin karşılama sayfasındaki işler. Her biri kendi sayfasında açılır
 * (`/app/projects/:id/<path>`); yeni bir iş eklemek için buraya bir satır ve App.tsx'e bir route eklemek yeterli.
 */
export type ProjectSection = 'menu' | 'campaigns';

export interface ProjectSectionDef {
  id: ProjectSection;
  icon: LucideIcon;
  title: TKey;
  body: TKey;
}

export const PROJECT_SECTIONS: ProjectSectionDef[] = [
  { id: 'menu', icon: ImageIcon, title: 'project.sectionMenuTitle', body: 'project.sectionMenuBody' },
  { id: 'campaigns', icon: Megaphone, title: 'project.sectionCampaignsTitle', body: 'project.sectionCampaignsBody' },
];

export function projectSectionPath(projectId: string, section: ProjectSection): string {
  return `/app/projects/${projectId}/${section}`;
}
