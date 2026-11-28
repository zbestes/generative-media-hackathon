import { useMutation } from '@tanstack/react-query';
import { FlaskConical, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useHealth, useMe } from '../lib/queries';
import { NativeChrome } from '../native/NativeChrome';
import { isNativeApp } from '../native/platform';
import { LanguageSwitcher } from './LanguageSwitcher';
import { Logo, LogoMark } from './Logo';
import { PixelBand } from './PixelBand';
import { Container, cn } from './ui';

/** Header kutucukları: koyu (night) zemin üzerinde 44px yüksekliğinde beyaz karolar. */
// İnce halka: karolar aşağı kaydırıldığında beyaz içerik üstünde de seçilsin diye.
const tileBase = 'flex h-11 shrink-0 items-center gap-2 rounded-lg px-4 text-[15px] font-medium ring-1 ring-ink/10 transition-colors';
const tile = `${tileBase} bg-white text-ink hover:bg-surface`;
const tileStatic = `${tileBase} bg-white text-ink`;
const tileBrand = `${tileBase} bg-brand font-semibold text-ink hover:bg-brand-dark`;

/** Sayfa en üstten `threshold` pikselden fazla kaydırıldı mı? */
function useScrolled(threshold = 8): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > threshold);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [threshold]);
  return scrolled;
}

function NavItem({ to, children }: { to: string; children: string }) {
  return (
    <NavLink to={to} end={to === '/listings'} className={tile}>
      {({ isActive }) => (
        <>
          {isActive && <span aria-hidden className="size-1.5 bg-brand" />}
          {children}
        </>
      )}
    </NavLink>
  );
}

/** Oturumu kapatır ve ana sayfaya döner. Web üst çubuğu ve native üst çubuk aynı akışı kullanır. */
function useLogout() {
  const navigate = useNavigate();
  return useMutation({
    mutationFn: () => api('/auth/logout', { method: 'POST' }),
    onSuccess: () => {
      queryClient.setQueryData(queryKeys.me, null);
      queryClient.removeQueries({ queryKey: queryKeys.projects });
      navigate('/');
    },
  });
}

function Navbar() {
  const { t } = useI18n();
  const { data: user } = useMe();
  const scrolled = useScrolled();
  const logout = useLogout();

  return (
    // fal.ai'deki gibi: en üstte koyu bant; aşağı kaydırınca bant kaybolur, karolar içeriğin üstünde yüzer.
    // Yüzerken boş alanlar tıklamayı alttaki içeriğe bırakır (pointer-events).
    <header className={cn('sticky top-0 z-30 transition-colors duration-200', scrolled ? 'pointer-events-none bg-transparent' : 'bg-night')}>
      <Container className="flex flex-wrap items-center gap-x-4 gap-y-2.5 pt-4 pb-4 *:pointer-events-auto">
        <Logo />
        <nav aria-label={t('nav.main')} className="flex grow flex-wrap gap-0.5">
          <NavItem to="/listings">{t('nav.listings')}</NavItem>
          <NavItem to="/listings/new">{t('nav.newListing')}</NavItem>
          {user && <NavItem to="/app">{t('nav.projects')}</NavItem>}
        </nav>
        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher inverted />
          {user ? (
            <>
              <span className={cn(tileStatic, 'max-lg:hidden')}>{user.name}</span>
              <button
                type="button"
                onClick={() => logout.mutate()}
                className={tile}
                title={t('nav.logout')}
                aria-label={t('nav.logout')}
              >
                <LogOut className="size-4" />
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={tile}>
                {t('nav.login')}
              </NavLink>
              <NavLink to="/register" className={tileBrand}>
                {t('nav.register')}
              </NavLink>
            </>
          )}
        </div>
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

/**
 * iOS uygulaması: üst ve alt çubuklar native (Liquid Glass) çizilir, web üst çubuğu ve alt bilgi gösterilmez.
 * İçerik, eklentinin yazdığı güvenli alan değişkenleriyle çubukların arasına oturur.
 */
function NativeLayout() {
  const logout = useLogout();
  const isHome = useLocation().pathname === '/';
  return (
    <div className="flex min-h-dvh flex-col pt-(--cap-native-navigation-top) pb-(--native-bottom)">
      <NativeChrome onLogout={() => logout.mutate()} />
      {isHome && (
        <div className="flex justify-center bg-white pt-1 pb-4">
          <LogoMark className="h-16" />
        </div>
      )}
      <MockBanner />
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}

export function Layout() {
  if (isNativeApp) return <NativeLayout />;
  return <WebLayout />;
}

function WebLayout() {
  const { t } = useI18n();
  // Ana sayfa koyu "açık ilanlar" bölümüyle biter; piksel şeridin boşlukları o zemini göstermeli.
  const endsDark = useLocation().pathname === '/';
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <MockBanner />
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="bg-surface text-ink">
        <PixelBand color="#F4F5F7" accents={['#FF3131']} className={endsDark ? 'bg-night' : 'bg-white'} />
        <Container className="flex flex-wrap justify-between gap-x-16 gap-y-8 pt-14 pb-10">
          <div className="flex max-w-md flex-col gap-3">
            <Logo />
            <p>{t('footer.tagline')}</p>
          </div>
          <nav aria-label={t('nav.footer')} className="flex flex-wrap gap-x-8 gap-y-2 text-[15px] font-medium">
            <NavLink to="/listings" className="flex min-h-11 items-center hover:underline">
              {t('nav.listings')}
            </NavLink>
            <NavLink to="/listings/new" className="flex min-h-11 items-center hover:underline">
              {t('nav.newListing')}
            </NavLink>
            <NavLink to="/app" className="flex min-h-11 items-center hover:underline">
              {t('nav.projects')}
            </NavLink>
          </nav>
        </Container>
      </footer>
    </div>
  );
}
