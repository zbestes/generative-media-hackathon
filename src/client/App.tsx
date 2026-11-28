import { Route, Routes } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { HomePage } from './pages/HomePage';
import { ListingDetailPage } from './pages/ListingDetailPage';
import { ListingManagePage } from './pages/ListingManagePage';
import { ListingsPage } from './pages/ListingsPage';
import { NewListingPage } from './pages/NewListingPage';
import { NewProjectPage } from './pages/NewProjectPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { ProjectPage } from './pages/ProjectPage';
import { ProjectWizardPage } from './pages/ProjectWizardPage';
import { CampaignWizardPage } from './pages/CampaignWizardPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />

        {/* Restoran sahibi — hesapsız */}
        <Route path="listings" element={<ListingsPage />} />
        <Route path="listings/new" element={<NewListingPage />} />
        <Route path="listings/:id" element={<ListingDetailPage />} />
        <Route path="listings/:id/manage" element={<ListingManagePage />} />

        <Route path="login" element={<AuthPage mode="login" />} />
        <Route path="register" element={<AuthPage mode="register" />} />

        {/* Üretim stüdyosu — giriş gerekli */}
        <Route path="app" element={<RequireAuth />}>
          <Route index element={<DashboardPage />} />
          <Route path="projects/new" element={<NewProjectPage />} />
          <Route path="projects/:id" element={<ProjectPage />} />
          <Route path="projects/:id/wizard" element={<ProjectWizardPage />} />
          <Route path="projects/:id/campaign-wizard" element={<CampaignWizardPage />} />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
