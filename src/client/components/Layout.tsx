import { useMutation } from '@tanstack/react-query';
import { FlaskConical, LogOut, UserRound } from 'lucide-react';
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
    <NavLink to={to} className={tile}>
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
  // Giriş ve kayıt sayfalarında üstteki "Giriş yap / Kayıt ol" yinelenmez: form zaten oradadır ve diğerine bağlantı verir.
  const { pathname } = useLocation();
  const onAuthPage = pathname === '/login' || pathname === '/register';

  return (
    // fal.ai'deki gibi: en üstte koyu bant; aşağı kaydırınca bant kaybolur, karolar içeriğin üstünde yüzer.
    // Yüzerken boş alanlar tıklamayı alttaki içeriğe bırakır (pointer-events).
    <header className={cn('sticky top-0 z-30 transition-colors duration-200', scrolled ? 'pointer-events-none bg-transparent' : 'bg-night')}>
      <Container className="flex flex-wrap items-center gap-x-4 gap-y-2.5 pt-4 pb-4 *:pointer-events-auto">
        <Logo />
        <nav aria-label={t('nav.main')} className="flex grow flex-wrap gap-0.5">
          {user && <NavItem to="/app">{t('nav.projects')}</NavItem>}
        </nav>
        <div className="flex flex-wrap items-center gap-2.5">
          <LanguageSwitcher inverted />
          {user ? (
            <>
              <NavLink to="/app/account" className={tile} title={t('nav.account')}>
                <UserRound className="size-4" />
                <span className="max-lg:hidden">{user.name}</span>
              </NavLink>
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
          ) : onAuthPage ? null : (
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

/** Sayfa sonu: web ve uygulama aynı alt bilgiyle biter (uygulamada sayfa "kesilmiş" gibi bitiyordu, 2026-11-28). */
function SiteFooter() {
  const { t } = useI18n();
  return (
    <footer className="bg-surface text-ink">
      <PixelBand color="#F4F5F7" accents={['#FF3131']} className="bg-white" />
      <Container className="flex flex-wrap justify-between gap-x-16 gap-y-8 pt-14 pb-10">
        <div className="flex max-w-md flex-col gap-3">
          <Logo />
          <p>{t('footer.tagline')}</p>
        </div>
        <nav aria-label={t('nav.footer')} className="flex flex-wrap gap-x-8 gap-y-2 text-[15px] font-medium">
          <NavLink to="/app" className="flex min-h-11 items-center hover:underline">
            {t('nav.projects')}
          </NavLink>
          <NavLink to="/register" className="flex min-h-11 items-center hover:underline">
            {t('nav.register')}
          </NavLink>
          <NavLink to="/login" className="flex min-h-11 items-center hover:underline">
            {t('nav.login')}
          </NavLink>
        </nav>
      </Container>
    </footer>
  );
}

/**
 * iOS uygulaması: üst ve alt çubuklar native (Liquid Glass) çizilir; web üst çubuğu yerine onlar, alt bilgi web'le aynı.
 * İçerik, eklentinin yazdığı güvenli alan değişkenleriyle çubukların arasına oturur.
 */
function NativeLayout() {
  const logout = useLogout();
  const isHome = useLocation().pathname === '/';
  return (
    <div className="flex min-h-dvh flex-col pt-(--cap-native-navigation-top)">
      <NativeChrome onLogout={() => logout.mutate()} />
      {/*
       * Web'de logo üst menüdedir; uygulamada native çubuk olduğu için ana sayfanın tepesinde, gece bandında durur.
       * Bant cam üst çubuğun ve durum çubuğunun arkasına kadar uzanır (çubuk saydam): üstte beyaz şerit, altta
       * lacivert bir kesik kalmaz. Yalnızca bant gecedir, sayfanın geri kalanı web'deki gibi kalır.
       */}
      {isHome && (
        <div className="-mt-(--cap-native-navigation-top) flex justify-center bg-night px-4 pt-[calc(var(--cap-native-navigation-top)+0.5rem)]">
          <LogoMark className="h-20" />
        </div>
      )}
      {/* Geliştirme modu uyarısı uygulamada gösterilmez: ekran tam görünsün (web'de durur). */}
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
      {/* Sekme çubuğunun altında kalan boşluk alt bilginin renginde: sayfa sonunda beyaz bir şerit kalmaz. */}
      <div aria-hidden className="h-(--native-bottom) shrink-0 bg-surface" />
    </div>
  );
}

export function Layout() {
  if (isNativeApp) return <NativeLayout />;
  return <WebLayout />;
}

function WebLayout() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <MockBanner />
      <main className="flex-1">
        <Outlet />
      </main>
      <SiteFooter />
    </div>
  );
}
