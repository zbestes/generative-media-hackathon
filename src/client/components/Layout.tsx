import { useMutation } from '@tanstack/react-query';
import { FlaskConical, LogOut } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useHealth, useMe } from '../lib/queries';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo } from './Logo';
import { Container, buttonClass, cn } from './ui';

function NavItem({ to, children }: { to: string; children: string }) {
  return (
    <NavLink
      to={to}
      end={to === '/listings'}
      className={({ isActive }) =>
        cn('rounded-lg px-3 py-2 text-sm font-semibold transition-colors', isActive ? 'text-white' : 'text-white/60 hover:text-white')
      }
    >
      {children}
    </NavLink>
  );
}

function Navbar() {
  const { t } = useI18n();
  const { data: user } = useMe();
  const navigate = useNavigate();

  const logout = useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.me, null);
      queryClient.removeQueries({ queryKey: queryKeys.projects });
      navigate('/');
    },
  });

  return (
    <header className="sticky top-0 z-30 bg-ink/95 backdrop-blur supports-[backdrop-filter]:bg-ink/85">
      <Container className="flex h-16 items-center gap-4">
        <Logo inverted />
        <nav className="ml-4 hidden items-center gap-1 md:flex">
          <NavItem to="/listings">{t('nav.listings')}</NavItem>
          <NavItem to="/listings/new">{t('nav.newListing')}</NavItem>
          {user && <NavItem to="/app">{t('nav.projects')}</NavItem>}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LanguageSwitcher inverted />
          {user ? (
            <>
              <span className="hidden text-sm text-white/70 lg:inline">{user.name}</span>
              <button
                type="button"
                onClick={() => logout.mutate()}
                className="grid size-9 place-items-center rounded-lg text-white/60 hover:bg-white/10 hover:text-white"
                title={t('nav.logout')}
                aria-label={t('nav.logout')}
              >
                <LogOut className="size-4" />
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className="hidden px-2 text-sm font-semibold text-white/70 hover:text-white sm:block">
                {t('nav.login')}
              </NavLink>
              <NavLink to="/register" className={buttonClass('primary', 'sm')}>
                {t('nav.register')}
              </NavLink>
            </>
          )}
        </div>
      </Container>
      {/* Mobil gezinme */}
      <Container className="flex gap-1 overflow-x-auto pb-2 md:hidden">
        <NavItem to="/listings">{t('nav.listings')}</NavItem>
        <NavItem to="/listings/new">{t('nav.newListing')}</NavItem>
        {user ? <NavItem to="/app">{t('nav.projects')}</NavItem> : <NavItem to="/login">{t('nav.login')}</NavItem>}
      </Container>
    </header>
  );
}

function MockBanner() {
  const { t } = useI18n();
  const { data } = useHealth();
  if (!data || (data.falMode === 'live' && data.feastMode === 'live')) return null;
  return (
    <div className="border-b border-amber-200 bg-amber-50 text-amber-900">
      <Container className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2 text-xs">
        <span className="flex items-center gap-1.5 font-bold">
          <FlaskConical className="size-3.5" />
          {t('mockBanner.title')}
        </span>
        {data.falMode === 'mock' && <span>{t('mockBanner.fal')}</span>}
        {data.feastMode === 'mock' && <span>{t('mockBanner.feast')}</span>}
      </Container>
    </div>
  );
}

export function Layout() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <MockBanner />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-ink/8 py-8">
        <Container className="flex flex-col items-center justify-between gap-3 text-sm text-ink-muted sm:flex-row">
          <Logo />
          <p>{t('footer.tagline')}</p>
        </Container>
      </footer>
    </div>
  );
}
