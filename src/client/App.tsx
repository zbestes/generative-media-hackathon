import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { AccountPage } from './pages/AccountPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { NewProjectPage } from './pages/NewProjectPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectHomePage } from './pages/ProjectHomePage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectWizardPage } from './pages/ProjectWizardPage';
import { CampaignWizardPage } from './pages/CampaignWizardPage';
import { SocialWizardPage } from './pages/SocialWizardPage';
import { BrandingWizardPage } from './pages/BrandingWizardPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />

        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="register" element={<AuthPage mode="register" />} />

        {/* Üretim stüdyosu — giriş gerekli */}
        <Route path="app" element={<RequireAuth />}>
          <Route index element={<DashboardPage />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="projects/new" element={<NewProjectPage />} />
          <Route path="projects/:id" element={<ProjectHomePage />} />
          <Route path="projects/:id/menu" element={<ProjectPage section="menu" />} />
          <Route path="projects/:id/campaigns" element={<ProjectPage section="campaigns" />} />
          <Route path="projects/:id/wizard" element={<ProjectWizardPage />} />
          <Route path="projects/:id/campaign-wizard" element={<CampaignWizardPage />} />
          <Route path="projects/:id/social" element={<SocialWizardPage />} />
          <Route path="projects/:id/branding" element={<BrandingWizardPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
