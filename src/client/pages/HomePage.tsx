import { Link } from 'react-router';
import { THEMES } from '../../shared/themes';
import { FoodStrip } from '../components/FoodStrip';
import { Marquee } from '../components/Marquee';
import { PixelBand } from '../components/PixelBand';
import { Ticket } from '../components/Ticket';
import { Container, Leader, buttonClass, cn } from '../components/ui';
import { useI18n } from '../i18n';
import { FOOD_PHOTOS, foodPhoto } from '../lib/food';
import { formatDate } from '../lib/format';
import { useDishImages, useListings, useMe, useRestaurantLogos } from '../lib/queries';

/**
 * Kayan banttaki restoran logoları: src/client/assets/restaurant-logos klasörüne konan
 * her görsel derleme anında otomatik eklenir (bkz. o klasördeki README).
 */
const logoModules = import.meta.glob<string>('../assets/restaurant-logos/*.{png,jpg,jpeg,webp,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
});

/** "../assets/restaurant-logos/koz-ocakbasi.png" → "koz ocakbasi" */
function logoName(path: string): string {
  const file = path.slice(path.lastIndexOf('/') + 1);
  return file.slice(0, file.lastIndexOf('.')).split('-').join(' ').split('_').join(' ');
}

/** Klasördeki (örnek) logolar: feast'ten yeterince logo gelmediğinde bandı doldurur. */
const SAMPLE_LOGOS = Object.entries(logoModules)
  .map(([path, url]) => ({ url, name: logoName(path) }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** Bant geniş ekranı doldursun diye az sayıda logo, en az bu kadar öğe olana dek tekrarlanır. */
const MIN_MARQUEE_ITEMS = 12;
/** feast'ten bu kadar logo geldiğinde örnek logolar artık eklenmez. */
const ENOUGH_FEAST_LOGOS = 8;

const heading = 'font-medium leading-[1.02] tracking-[-0.04em] text-[clamp(32px,4.6vw,60px)]';
const mono = 'font-mono text-[13px] leading-relaxed';

/** Kayan şeritteki işaret kareleri: tek vurgu kırmızı, "üretildi" işareti lime, nötr ink. */
const STRIP_DOTS = ['#FF3131', '#ADFF00', '#14141A'];

/** Restoran teması: kahramandaki "sonra" yarısının zemini ve tabak kenarı. */
const [THEME_BACKDROP, THEME_RIM] = THEMES[0].swatch;

/** "Lens" çizgisinin iki yanına serpilmiş pikseller: dönüşümün fal tarafı. */
const LENS_PIXELS: Array<{ top: string; offset: number; color: string }> = [
  { top: '9%', offset: -26, color: THEME_BACKDROP },
  { top: '22%', offset: -14, color: THEME_RIM },
  { top: '71%', offset: -38, color: THEME_BACKDROP },
  { top: '84%', offset: -14, color: '#ADFF00' },
  { top: '15%', offset: 2, color: '#1E1E28' },
  { top: '78%', offset: 14, color: '#1E1E28' },
];

/**
 * Kahraman görseli: ürünün kendisi tek karede. Yavaş dönen (fotoğraf) tabak ortadan bir "lens" çizgisiyle
 * bölünür; solda mutfaktan gelen ham fotoğraf (gri), sağda restoran temasında menüye hazır hali.
 * Altında işin sipariş fişi durur. Tamamen dekoratiftir.
 */
function LensHero() {
  const { t } = useI18n();
  const plate = 'size-full animate-turntable object-cover motion-reduce:animate-none';
  const dish = foodPhoto('kebap');
  return (
    <div aria-hidden className="relative mb-9 ml-auto max-w-[480px] min-w-0 flex-[2_1_380px]">
      <div className="relative aspect-square overflow-hidden rounded-lg bg-night-soft">
        <span className="absolute inset-y-0 right-0 left-1/2" style={{ background: THEME_BACKDROP }} />
        <span className="absolute inset-[14%] overflow-hidden rounded-full brightness-75 contrast-[.85] grayscale">
          <img src={dish} alt="" className={plate} />
        </span>
        <span className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
          <span className="absolute inset-[14%] overflow-hidden rounded-full" style={{ boxShadow: `0 0 0 10px ${THEME_RIM}` }}>
            <img src={dish} alt="" className={plate} />
          </span>
        </span>
        {LENS_PIXELS.map((pixel) => (
          <span
            key={`${pixel.top}-${pixel.offset}`}
            className="absolute size-3"
            style={{ top: pixel.top, left: `calc(50% + ${pixel.offset}px)`, background: pixel.color }}
          />
        ))}
        <span className="absolute inset-y-0 left-1/2 -ml-px w-0.5 bg-lime" />
        <span className="absolute inset-y-0 left-1/2 -ml-[22px] flex w-11 animate-scan items-center motion-reduce:animate-none">
          <span className="grid size-11 place-items-center bg-lime">
            <span className="grid size-[22px] place-items-center border-4 border-ink">
              <span className="size-1.5 bg-brand" />
            </span>
          </span>
        </span>
        <span className="absolute top-3 left-3 bg-night px-2 py-1 font-mono text-[11px] text-night-muted">{t('products.source')}</span>
        <span className="absolute top-3 right-3 px-2 py-1 font-mono text-[11px] text-ink" style={{ background: THEME_RIM }}>
          {t('themes.restaurant.name')}
        </span>
      </div>
      <Ticket title={t('home.productTag')} className="absolute -bottom-9 left-4 w-[min(270px,78%)]">
        <span className="text-ink-muted">
          {t('generation.status.queued')} → {t('generation.status.running')} → {t('generation.status.completed')}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2 bg-brand" />
          {t('products.publish')}
        </span>
      </Ticket>
    </div>
  );
}

/** Üç üretim türünün kart üstü görselleri: fotoğraf değil, işin kendisini anlatan kompozisyonlar. */
function FeatureArt({ kind }: { kind: 'product' | 'campaign' | 'video' }) {
  if (kind === 'product') {
    return (
      <span aria-hidden className="flex h-[190px] items-stretch bg-night-soft">
        <span className="flex flex-1 items-center justify-center">
          <img src={foodPhoto('kebap')} alt="" className="size-24 rounded-full object-cover brightness-75 contrast-[.85] grayscale" />
        </span>
        <span className="flex flex-col justify-center gap-1">
          <span className="size-2.5 bg-lime" />
          <span className="ml-2.5 size-2.5 bg-lime" />
          <span className="size-2.5 bg-lime" />
        </span>
        <span className="ml-3.5 flex flex-[1.3] items-center justify-center" style={{ background: THEME_BACKDROP }}>
          <img
            src={foodPhoto('kebap')}
            alt=""
            className="size-[124px] rounded-full object-cover"
            style={{ boxShadow: `0 0 0 6px ${THEME_RIM}` }}
          />
        </span>
      </span>
    );
  }
  if (kind === 'campaign') {
    return (
      <span aria-hidden className="relative flex h-[190px] flex-col justify-between overflow-hidden bg-night p-3.5 text-white">
        <img
          src={foodPhoto('izgara')}
          alt=""
          className="absolute top-[18px] -right-[46px] size-[170px] rounded-full object-cover shadow-[0_0_0_6px_var(--color-brand)]"
        />
        <span className="relative self-start bg-lime px-1.5 py-0.5 font-mono text-[11px] text-ink">feast</span>
        <span className="relative flex flex-col gap-1.5">
          <span className="h-3 w-28 bg-white" />
          <span className="h-3 w-20 bg-white" />
          <span className="h-1.5 w-14 bg-white/50" />
        </span>
      </span>
    );
  }
  const bars = [30, 70, 45, 100, 60, 85, 35, 75, 50, 90, 40, 65];
  return (
    <span aria-hidden className="flex h-[190px] flex-col justify-center gap-3 bg-night p-3.5">
      <span className="grid h-[104px] grid-cols-4 gap-1.5">
        {[2.4, 2, 1.6, 1.2].map((zoom, index) => (
          <span key={zoom} className="relative flex items-center justify-center overflow-hidden bg-[#FFD9D4]">
            <img
              src={foodPhoto('meze')}
              alt=""
              className="absolute size-full object-cover mix-blend-multiply"
              style={{ transform: `scale(${zoom})` }}
            />
            {index === 2 && (
              <span className="relative grid size-9 place-items-center bg-brand">
                <svg width="14" height="14" viewBox="0 0 24 24" className="fill-ink">
                  <path d="M7 4v16l13-8z" />
                </svg>
              </span>
            )}
          </span>
        ))}
      </span>
      <span className="flex h-7 items-center gap-[3px]">
        {bars.map((height, index) => (
          <span key={index} className="w-1 bg-lime" style={{ height: `${height}%` }} />
        ))}
      </span>
    </span>
  );
}

export function HomePage() {
  const { t, locale } = useI18n();
  const { data: user } = useMe();
  const { data: listings } = useListings();
  const { data: feastLogos = [] } = useRestaurantLogos();
  // Tema kartlarındaki tabaklar feast menülerinden gelen ürün görselleridir; hiçbiri üretilmez.
  // feast'ten görsel gelmediyse (ör. mock mod) depodaki fotoğraflar gösterilir.
  const { data: feastDishes = [] } = useDishImages();
  const dishPhotos = feastDishes.length > 0 ? feastDishes.map((dish) => dish.imageUrl) : FOOD_PHOTOS;
  // Önce feast-api'den gelen (bağlı projelerin) restoran logoları, sonra bandı dolduran örnekler.
  const logos = [
    ...feastLogos.map((logo) => ({ url: logo.logoUrl, name: logo.name })),
    ...(feastLogos.length >= ENOUGH_FEAST_LOGOS ? [] : SAMPLE_LOGOS),
  ];
  const logoRepeats = logos.length > 0 ? Math.ceil(MIN_MARQUEE_ITEMS / logos.length) : 0;
  const createHref = user ? '/app' : '/register';

  const features = [
    { key: 'product', tone: 'bg-night text-white', desc: 'text-night-muted', rule: 'border-white/30', mark: 'bg-brand' },
    { key: 'campaign', tone: 'bg-brand text-ink', desc: 'text-ink', rule: 'border-ink', mark: 'bg-ink' },
    { key: 'video', tone: 'bg-surface text-ink', desc: 'text-ink-muted', rule: 'border-ink/30', mark: 'bg-ink-muted' },
  ] as const;
  const strip = [1, 2, 3, 4, 5, 6].map((n) => t(`home.strip${n}` as 'home.strip1'));
  const steps = [1, 2, 3, 4].map((n) => ({
    title: t(`home.step${n}Title` as 'home.step1Title'),
    desc: t(`home.step${n}Desc` as 'home.step1Desc'),
  }));

  return (
    <>
      {/* Kahraman: header ile aynı koyu zeminde devam eder */}
      <section className="overflow-hidden bg-night text-white">
        <Container className="flex flex-wrap items-center gap-12 pt-20 pb-16 sm:pt-24">
          <div className="flex min-w-0 flex-[3_1_520px] flex-col gap-5">
            <h1 className="text-[clamp(40px,6.2vw,88px)] leading-[0.98] font-medium tracking-[-0.04em]">{t('home.title')}</h1>
            <p className={cn(mono, 'max-w-[540px] text-sm text-night-muted')}>{t('home.subtitle')}</p>
            <div className="flex flex-wrap gap-2 pt-1.5">
              <Link to={createHref} className={buttonClass('primary', 'lg')}>
                {t('home.ctaCreate')}
              </Link>
              <Link to="/listings/new" className={buttonClass('secondary', 'lg', 'ring-0')}>
                {t('home.ctaListing')}
              </Link>
            </div>
          </div>
          <LensHero />
        </Container>
        <PixelBand color="#FFFFFF" accents={['#FF3131', '#ADFF00']} />
      </section>

      {/* Kayan bant: restoran logoları; logo yoksa özellik etiketleri */}
      <section aria-label={logos.length > 0 ? t('home.logosLabel') : t('home.stripLabel')} className="flex flex-col gap-4 pt-7 pb-3">
        {logos.length > 0 ? (
          <Marquee>
            {Array.from({ length: logoRepeats }, (_, repeat) =>
              logos.map((logo) => (
                <span key={`${repeat}-${logo.url}`} className="flex h-16 items-center px-8">
                  {/* Tekrarlar ekran okuyucuya ikinci kez okunmasın diye boş alt metin alır. */}
                  <img src={logo.url} alt={repeat === 0 ? logo.name : ''} className="h-10 w-auto max-w-[180px] object-contain" />
                </span>
              )),
            )}
          </Marquee>
        ) : (
          <Marquee>
            {strip.map((label, index) => (
              <span key={label} className="flex items-center gap-3.5 px-7 text-[26px] font-semibold tracking-[-0.04em] whitespace-nowrap">
                <span aria-hidden className="size-3.5" style={{ background: STRIP_DOTS[index % STRIP_DOTS.length] }} />
                {label}
              </span>
            ))}
          </Marquee>
        )}
      </section>

      {/* Üç üretim türü */}
      <Container className="flex flex-col gap-8 pt-16 pb-10">
        <h2 className={cn(heading, 'max-w-[760px]')}>{t('home.featuresTitle')}</h2>
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
          {features.map((feature) => (
            <Link key={feature.key} to={createHref} className={cn('flex min-h-[420px] flex-col overflow-hidden rounded-lg', feature.tone)}>
              <FeatureArt kind={feature.key} />
              <span className="flex grow flex-col gap-3.5 p-6">
                <span className="self-start rounded-lg bg-white px-2.5 py-1 text-[13px] font-medium text-ink">{t(`home.${feature.key}Tag`)}</span>
                <span className="text-[30px] leading-[1.05] font-medium tracking-[-0.04em]">{t(`home.${feature.key}Title`)}</span>
                <span className={cn(mono, feature.desc)}>{t(`home.${feature.key}Desc`)}</span>
                <span className={cn('mt-auto flex items-center gap-2 border-t border-dashed pt-3.5 text-sm font-medium', feature.rule)}>
                  <span aria-hidden className={cn('size-2', feature.mark)} />
                  {t(`home.${feature.key}Foot`)}
                </span>
              </span>
            </Link>
          ))}
        </div>
      </Container>

      {/* Temalar: her tema bir "masa düzeni", üstünde aynı tabak */}
      <section className="flex flex-col gap-7 pt-14 pb-16">
        <Container className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
          <h2 className={cn(heading, 'max-w-[620px]')}>{t('home.themesTitle', { count: THEMES.length })}</h2>
          <p className={cn(mono, 'max-w-[300px] text-ink-muted')}>{t('home.themesDesc')}</p>
        </Container>
        <Marquee slow>
          {THEMES.map((theme, index) => (
            <div key={theme.id} className="mr-3 flex w-[300px] shrink-0 flex-col rounded-lg bg-surface">
              <span aria-hidden className="flex h-60 items-center justify-center rounded-t-lg" style={{ background: theme.swatch[0] }}>
                <img
                  src={dishPhotos[index % dishPhotos.length]}
                  alt=""
                  loading="lazy"
                  className="size-[170px] rounded-full object-cover"
                  style={{ boxShadow: `0 0 0 8px ${theme.swatch[1]}` }}
                />
              </span>
              <span className="flex flex-col gap-1.5 p-4">
                <span className="text-[22px] font-medium tracking-[-0.03em]">{t(`themes.${theme.id}.name`)}</span>
                <span className="font-mono text-xs leading-normal text-ink-muted">{t(`themes.${theme.id}.desc`)}</span>
              </span>
            </div>
          ))}
        </Marquee>
      </section>

      {/* Nasıl çalışır: menü gibi okunan dört satır */}
      <Container className="flex flex-wrap items-start gap-x-14 gap-y-8 pb-20">
        <h2 className={cn(heading, 'min-w-0 flex-[1_1_300px]')}>{t('home.stepsTitle')}</h2>
        <ol className="flex min-w-0 flex-[2_1_480px] flex-col border-t-2 border-ink">
          {steps.map((step, index) => {
            const last = index === steps.length - 1;
            return (
              <li key={step.title} className={cn('flex flex-col gap-1.5 py-[18px]', !last && 'border-b border-line')}>
                <span className="flex items-baseline gap-2.5">
                  <span className={cn('text-2xl font-medium tracking-[-0.03em]', last && 'text-brand-text')}>{step.title}</span>
                  <Leader />
                  <span className="font-mono text-[13px] text-ink-muted">0{index + 1}</span>
                </span>
                <span className="text-ink-muted">{step.desc}</span>
              </li>
            );
          })}
        </ol>
      </Container>

      {/* Açık ilanlar */}
      <PixelBand color="#13131A" />
      <section className="bg-night text-white">
        <Container className="flex flex-col gap-8 pt-16 pb-20">
          <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-4">
            <div className="flex max-w-[620px] flex-col gap-3.5">
              <h2 className={heading}>{t('listings.title')}</h2>
              <p className={cn(mono, 'text-night-muted')}>{t('listings.subtitle')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link to="/listings" className={buttonClass('secondary', 'lg', 'ring-0')}>
                {t('home.allListings')}
              </Link>
              <Link to="/listings/new" className={buttonClass('primary', 'lg')}>
                {t('nav.newListing')}
              </Link>
            </div>
          </div>
          <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(280px,1fr))]">
            {(listings ?? []).slice(0, 2).map((listing) => (
              <article key={listing.id} className="flex flex-col overflow-hidden rounded-lg bg-night-soft">
                <FoodStrip seed={listing.id} className="h-[120px]" />
                <div className="flex grow flex-col gap-3 p-5">
                <h3 className="text-[22px] font-medium tracking-[-0.03em]">{listing.restaurantName}</h3>
                <p className="font-mono text-xs text-night-muted">
                  {listing.city} · {formatDate(listing.createdAt, locale)}
                </p>
                <p className="line-clamp-3 text-white/90">{listing.description}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {listing.needs.map((need) => (
                    <li key={need} className="rounded-lg bg-white/10 px-2 py-1 font-mono text-xs">
                      {t(`listings.needs.${need}`)}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex items-center justify-between gap-2 border-t border-dashed border-white/25 pt-3">
                  <span className="font-mono text-xs text-night-muted">{listing.budget ? `${t('listings.budget')} · ${listing.budget}` : ''}</span>
                  <Link to={`/listings/${listing.id}`} className="flex min-h-11 items-center text-sm font-semibold text-lime hover:underline">
                    {t('home.viewListing')}
                  </Link>
                </div>
                </div>
              </article>
            ))}
            <article className="flex flex-col gap-3 rounded-lg bg-white p-5 text-ink">
              <span className="font-mono text-xs text-ink-muted">{t('home.ownerEyebrow')}</span>
              <h3 className="text-[28px] leading-[1.05] font-medium tracking-[-0.04em]">{t('home.ownerTitle')}</h3>
              <p className="text-ink-muted">{t('home.ownerDesc')}</p>
              <Link to="/listings/new" className={buttonClass('primary', 'md', 'mt-auto self-start')}>
                {t('nav.newListing')}
              </Link>
            </article>
          </div>
        </Container>
      </section>
    </>
  );
}
