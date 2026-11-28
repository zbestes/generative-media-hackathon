import { ArrowRight, Camera, ChefHat, Handshake, Megaphone, Send, Sparkles, Store } from 'lucide-react';
import { Link } from 'react-router';
import { Container, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { useMe } from '../lib/queries';

export function HomePage() {
  const { t } = useI18n();
  const { data: user } = useMe();

  const steps = [
    { icon: Store, title: t('home.step1Title'), desc: t('home.step1Desc') },
    { icon: Handshake, title: t('home.step2Title'), desc: t('home.step2Desc') },
    { icon: Sparkles, title: t('home.step3Title'), desc: t('home.step3Desc') },
    { icon: Send, title: t('home.step4Title'), desc: t('home.step4Desc') },
  ];

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden bg-ink text-white">
        <div className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-brand/25 blur-3xl" />
        <Container className="relative grid gap-12 py-20 lg:grid-cols-[1.2fr_1fr] lg:py-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/80 ring-1 ring-white/15">
              <Sparkles className="size-3.5 text-brand" />
              {t('home.eyebrow')}
            </span>
            <h1 className="mt-6 text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              {t('home.titleStart')} <span className="text-brand">{t('home.titleAccent')}</span> {t('home.titleEnd')}
            </h1>
            <p className="mt-6 max-w-xl text-lg text-white/70">{t('home.subtitle')}</p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Link to="/listings/new" className={buttonClass('primary', 'lg')}>
                {t('home.ctaListing')}
                <ArrowRight className="size-4" />
              </Link>
              <Link
                to={user ? '/app' : '/register'}
                className={buttonClass('secondary', 'lg', 'bg-transparent text-white ring-white/25 hover:bg-white/10 hover:ring-white/40')}
              >
                {t('home.ctaCreate')}
              </Link>
            </div>
          </div>

          {/* Dekoratif menü kartları */}
          <div className="relative hidden lg:block" aria-hidden>
            <div className="absolute top-6 left-6 w-60 rotate-[-6deg] rounded-3xl bg-white p-3 shadow-2xl">
              <div className="aspect-square rounded-2xl bg-gradient-to-br from-amber-200 via-orange-300 to-red-400" />
              <div className="mt-3 h-3 w-2/3 rounded-full bg-ink/10" />
              <div className="mt-2 h-3 w-1/3 rounded-full bg-brand/30" />
            </div>
            <div className="absolute top-20 right-0 w-60 rotate-[5deg] rounded-3xl bg-white p-3 shadow-2xl">
              <div className="relative aspect-square overflow-hidden rounded-2xl bg-gradient-to-br from-stone-800 via-stone-700 to-amber-700">
                <span className="absolute right-2 bottom-2 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold">AI</span>
              </div>
              <div className="mt-3 h-3 w-3/4 rounded-full bg-ink/10" />
              <div className="mt-2 h-3 w-1/4 rounded-full bg-brand/30" />
            </div>
          </div>
        </Container>
      </section>

      {/* Nasıl çalışır */}
      <section className="py-20">
        <Container>
          <h2 className="text-center text-3xl font-extrabold tracking-tight">{t('home.stepsTitle')}</h2>
          <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map(({ icon: Icon, title, desc }, i) => (
              <li key={title} className="relative rounded-2xl bg-surface p-6 ring-1 ring-ink/8">
                <span className="absolute top-5 right-5 text-4xl font-extrabold text-ink/5">{i + 1}</span>
                <span className="grid size-11 place-items-center rounded-xl bg-brand text-white">
                  <Icon className="size-5" />
                </span>
                <h3 className="mt-4 font-bold">{title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{desc}</p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      {/* Kitleler */}
      <section className="pb-20">
        <Container className="grid gap-6 md:grid-cols-2">
          <div className="rounded-3xl bg-ink p-8 text-white">
            <ChefHat className="size-8 text-brand" />
            <h3 className="mt-4 text-2xl font-extrabold">{t('home.ownerTitle')}</h3>
            <p className="mt-2 text-white/70">{t('home.ownerDesc')}</p>
            <Link to="/listings/new" className={buttonClass('primary', 'md', 'mt-6')}>
              {t('nav.newListing')}
              <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="rounded-3xl bg-brand-soft p-8 ring-1 ring-brand/15">
            <div className="flex gap-2 text-brand">
              <Camera className="size-8" />
              <Megaphone className="size-8" />
            </div>
            <h3 className="mt-4 text-2xl font-extrabold">{t('home.creatorTitle')}</h3>
            <p className="mt-2 text-ink-muted">{t('home.creatorDesc')}</p>
            <Link to="/listings" className={buttonClass('dark', 'md', 'mt-6')}>
              {t('nav.listings')}
              <ArrowRight className="size-4" />
            </Link>
          </div>
        </Container>
      </section>
    </>
  );
}
