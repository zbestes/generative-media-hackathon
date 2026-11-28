import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { THEMES } from '../../shared/themes';
import { Marquee } from '../components/Marquee';
import { PixelBand } from '../components/PixelBand';
import { Ticket } from '../components/Ticket';
import { Container, Leader, buttonClass, cn } from '../components/ui';
import { useI18n } from '../i18n';
import { foodPhoto } from '../lib/food';
import { themePreview } from '../lib/themePreview';
import { useMe, useRestaurantLogos } from '../lib/queries';


const heading = 'font-medium leading-[1.02] tracking-[-0.04em] text-[clamp(28px,4.6vw,60px)]';
const mono = 'font-mono text-[13px] leading-relaxed';

/** Kayan şeritteki işaret kareleri: tek vurgu kırmızı, "üretildi" işareti lime, nötr ink. */
const STRIP_DOTS = ['#FF3131', '#ADFF00', '#14141A'];
/** Bant geniş ekranı doldursun diye az sayıda restoran, en az bu kadar öğe olana dek tekrarlanır. */
const MIN_MARQUEE_ITEMS = 12;

/**
 * Restoran teması: kahramandaki "sonra" yarısının zemini, tabak kenarı ve etiketi aynı temadan gelir (önce renkler
 * ilk temadan, etiket "Rustic wood"dan geliyordu).
 */
const HERO_THEME = THEMES.find((theme) => theme.id === 'rustic-wood') ?? THEMES[0];
const [THEME_BACKDROP, THEME_RIM] = HERO_THEME.swatch;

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
/**
 * Ham tarafın "telefon fotoğrafı" dokusu: ince kumlanma (SVG gürültü). Kenarlar kararır (vinyet), ışık sarı.
 * Aynı fotoğrafın iki işlenişi; yapay zekâyla üretilmiş görsel yok.
 */
const PHONE_GRAIN =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)' opacity='0.55'/></svg>\")";

/**
 * Tema kartlarının görünüşü: aynı tabak her temada o temanın sahnesinde, ışığında ve tabak kenarıyla durur; temalar
 * yan yana karşılaştırılır. Yalnızca CSS (zemin dokusu, ışık, görsel süzgeci), görsel üretilmez.
 */
interface ThemeLook {
  stage: string;
  footer: string;
  /** Koyu zeminli tema: alt yazı açık renk. */
  dark: boolean;
  image: string;
}

const THEME_LOOKS: Record<string, ThemeLook> = {
  'minimal-studio': {
    stage: 'linear-gradient(180deg,#ffffff 0%,#e7e5e4 100%)',
    footer: '#f5f5f4',
    dark: false,
    image: 'brightness-[1.06] saturate-[.95]',
  },
  'rustic-wood': {
    stage: 'repeating-linear-gradient(92deg,#6b3e24 0 14px,#7c4a2d 14px 22px,#5e361f 22px 34px)',
    footer: '#5e361f',
    dark: true,
    image: 'sepia-[.2] saturate-[1.15] contrast-[1.05]',
  },
  'dark-moody': {
    stage: 'radial-gradient(circle at 50% 28%,#4a3b2c 0%,#1c1917 62%)',
    footer: '#1c1917',
    dark: true,
    image: 'brightness-[.82] contrast-[1.2] saturate-[1.1]',
  },
  'bright-fresh': {
    stage: 'radial-gradient(circle at 78% 18%,#fffbeb 0%,#fde68a 58%)',
    footer: '#fde68a',
    dark: false,
    image: 'brightness-[1.08] saturate-[1.35]',
  },
  'street-food': {
    stage: 'radial-gradient(rgb(31 41 55 / 0.28) 1.5px, transparent 1.6px) 0 0 / 12px 12px, #f97316',
    footer: '#f97316',
    dark: false,
    image: 'contrast-[1.25] saturate-[1.35]',
  },
  'fine-dining': {
    stage: 'radial-gradient(circle at 50% 40%,#1e293b 0%,#0f172a 70%)',
    footer: '#0f172a',
    dark: true,
    image: 'contrast-[1.05] saturate-[1.05]',
  },
};

function themeLook(theme: (typeof THEMES)[number]): ThemeLook {
  return (
    THEME_LOOKS[theme.id] ?? {
      stage: theme.swatch[0],
      footer: '#f4f5f7',
      dark: false,
      image: '',
    }
  );
}

/** Önizleme menüsündeki ürünler: feast'in kendi fotoğrafları; adlar yemek adıdır (her dilde aynı). */
const PREVIEW_ITEMS = [
  { photo: 'corba', name: 'Mercimek Çorbası', price: '₺120' },
  { photo: 'kebap', name: 'Adana Kebap', price: '₺480' },
  { photo: 'tatli', name: 'Künefe', price: '₺220' },
  { photo: 'pide', name: 'Kıymalı Pide', price: '₺260' },
];

/**
 * Temanın bir menüye uygulanmış hâli (feast web'deki tema önizlemeleri gibi): liste ve galeri olarak iki küçük
 * telefon ekranı. Zemin, yazı rengi, vurgu (fiş/fiyat), ürün görsellerinin süzgeci ve tabak kenarı temadan gelir.
 * Cihaz çizimi olduğu için köşeler yuvarlaktır; arayüzün 2 px köşe kuralının tek istisnası budur.
 */
function ThemeMenuPreview({ look, accent, rim }: { look: ThemeLook; accent: string; rim: string }) {
  const { t } = useI18n();
  const text = look.dark ? 'text-white' : 'text-ink';
  const muted = look.dark ? 'text-white/60' : 'text-ink/55';
  const thumb = (photo: string, size: string) => (
    <img src={foodPhoto(photo)} alt="" loading="lazy" className={cn('shrink-0 rounded-full object-cover', size, look.image)} style={{ boxShadow: `0 0 0 2px ${rim}` }} />
  );
  const screen = 'absolute top-5 h-[210px] w-[124px] overflow-hidden rounded-[14px] p-2.5 shadow-[0_18px_36px_-12px_rgb(0_0_0/0.45)] ring-1 ring-black/10';
  const chips = [t('home.previewSoups'), t('home.previewMains'), t('home.previewDesserts')];
  return (
    <>
      <span className={cn(screen, 'left-[34px] -rotate-3')} style={{ background: look.footer }}>
        <span className={cn('block text-[11px] font-semibold tracking-[-0.02em]', text)}>{t('home.previewMenu')}</span>
        <span className="mt-1.5 flex gap-1">
          {chips.map((chip, index) => (
            <span
              key={chip}
              className={cn('rounded-full px-1.5 py-0.5 text-[6.5px] leading-none', index === 0 ? 'text-white' : muted)}
              style={index === 0 ? { background: accent } : { boxShadow: `inset 0 0 0 1px ${rim}` }}
            >
              {chip}
            </span>
          ))}
        </span>
        <span className="mt-2 flex flex-col gap-1.5">
          {PREVIEW_ITEMS.slice(0, 3).map((item) => (
            <span key={item.name} className="flex items-center gap-1.5">
              {thumb(item.photo, 'size-8')}
              <span className="flex min-w-0 flex-col">
                <span className={cn('truncate text-[7.5px] font-semibold', text)}>{item.name}</span>
                <span className="text-[7px] font-semibold" style={{ color: accent }}>
                  {item.price}
                </span>
              </span>
            </span>
          ))}
        </span>
      </span>
      <span className={cn(screen, 'right-[34px] rotate-3')} style={{ background: look.footer }}>
        <span className={cn('block text-[11px] font-semibold tracking-[-0.02em]', text)}>{t('home.previewMenu')}</span>
        <span className="mt-2 grid grid-cols-2 gap-1.5">
          {PREVIEW_ITEMS.map((item) => (
            <span key={item.name} className="flex flex-col items-center gap-1">
              {thumb(item.photo, 'size-[46px]')}
              <span className={cn('w-full truncate text-center text-[6.5px] font-medium', muted)}>{item.name}</span>
            </span>
          ))}
        </span>
      </span>
    </>
  );
}

/** Kahramanda sırayla dönen yemekler: feast'in kendi mutfak fotoğrafları, her biri görünüşçe farklı. */
const HERO_DISHES = ['kebap', 'pide', 'manti', 'meze', 'izgara', 'tatli'].map(foodPhoto);
/** Her yemek bu kadar kalır; geçiş yumuşak bir çapraz geçiştir. */
const HERO_DISH_MS = 6000;

/**
 * Tabak: tüm yemekler üst üste tek bir dönen katmanda durur, yalnızca saydamlıkları değişir. Böylece yemek
 * değişirken dönüş kesilmez ve hepsi önceden yüklenir. Süzgeç görselin kendisindedir (WebKit, süzgeçli yuvarlak
 * kapta dönen görselin köşesini kırpmıyordu; iOS, 2026-11-28).
 */
function HeroPlate({ active, filter }: { active: number; filter: string }) {
  return (
    <span className="absolute inset-0 animate-turntable motion-reduce:animate-none">
      {HERO_DISHES.map((src, index) => (
        <img
          key={src}
          src={src}
          alt=""
          className={cn('absolute inset-0 size-full object-cover transition-opacity duration-700', filter, index === active ? 'opacity-100' : 'opacity-0')}
        />
      ))}
    </span>
  );
}

function LensHero() {
  const { t } = useI18n();
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => setActive((current) => (current + 1) % HERO_DISHES.length), HERO_DISH_MS);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <div aria-hidden className="relative mb-9 ml-auto max-w-[480px] min-w-0 flex-[2_1_380px]">
      <div className="relative aspect-square overflow-hidden rounded-lg bg-night-soft">
        <span className="absolute inset-y-0 right-0 left-1/2" style={{ background: THEME_BACKDROP }} />
        {/*
         * Ham taraf: restoranın kendi telefon fotoğrafı gibi (içeride sarı ışık, soluk renk, düşük kontrast, hafif
         * yumuşak, kararmış kenarlar, kumlanma). Tabak dönerken her parça ortadaki çizgiyi geçince profesyonel çekime
         * dönüşür: ürünün yaptığı iş tek bakışta görünsün.
         */}
        <span className="absolute inset-[14%] overflow-hidden rounded-full">
          <HeroPlate active={active} filter="blur-[0.8px] sepia-[.55] saturate-[.7] brightness-[.88] contrast-[.82] hue-rotate-[-8deg]" />
          <span className="absolute inset-0 bg-[radial-gradient(circle,transparent_45%,rgb(20_14_6/0.55)_100%)]" />
          <span className="absolute inset-0 opacity-40 mix-blend-overlay" style={{ backgroundImage: PHONE_GRAIN }} />
        </span>
        <span className="absolute inset-0 [clip-path:inset(0_0_0_50%)]">
          {/* Cilalı taraf: canlı renk ve kontrast; çizgiden geçen parçanın üstünde yumuşak bir ışık parlaması. */}
          <span className="absolute inset-[14%] overflow-hidden rounded-full" style={{ boxShadow: `0 0 0 10px ${THEME_RIM}` }}>
            <HeroPlate active={active} filter="contrast-[1.1] saturate-[1.3] brightness-[1.04]" />
            {/* Stüdyo ışığı: üstten yumuşak aydınlık; çizgide dönüşüm anını gösteren parlama. */}
            <span className="absolute inset-0 bg-[radial-gradient(circle_at_70%_25%,rgb(255_255_255/0.28),transparent_55%)]" />
            <span className="absolute inset-y-0 left-1/2 w-1/4 bg-gradient-to-r from-white/50 to-transparent mix-blend-overlay" />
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
        <span className="absolute top-3 left-3 bg-night px-2 py-1 font-mono text-[11px] text-night-muted">{t('home.heroBefore')}</span>
        <span className="absolute top-3 right-3 px-2 py-1 font-mono text-[11px] text-ink" style={{ background: THEME_RIM }}>
          {t(`themes.${HERO_THEME.id}.name`)}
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
  const { t } = useI18n();
  const { data: user } = useMe();
  const { data: feastLogos = [] } = useRestaurantLogos();
  // Bant yalnızca feast-api'den gelen restoranlardır (profil fotoğrafı + ad); örnek/uydurma restoran gösterilmez.
  // feast'ten restoran gelmezse bant özellik etiketlerini gösterir.
  const logos = feastLogos.map((logo) => ({ url: logo.logoUrl, name: logo.name }));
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
            <h1 className="text-[clamp(34px,6.2vw,88px)] leading-[0.98] font-medium tracking-[-0.04em]">{t('home.title')}</h1>
            <p className={cn(mono, 'max-w-[540px] text-sm text-night-muted')}>{t('home.subtitle')}</p>
            <div className="flex flex-wrap gap-2 pt-1.5">
              <Link to={createHref} className={buttonClass('primary', 'lg')}>
                {t('home.ctaCreate')}
              </Link>
              {!user && (
                <Link to="/login" className={buttonClass('secondary', 'lg', 'ring-0')}>
                  {t('nav.login')}
                </Link>
              )}
            </div>
          </div>
          <LensHero />
        </Container>
        <PixelBand color="#FFFFFF" accents={['#FF3131', '#ADFF00']} />
      </section>

      {/* Kayan bant: feast restoranlarının profil fotoğrafı ve adı; restoran yoksa özellik etiketleri */}
      <section aria-label={logos.length > 0 ? t('home.logosLabel') : t('home.stripLabel')} className="flex flex-col gap-4 pt-7 pb-3">
        {logos.length > 0 ? (
          <Marquee>
            {Array.from({ length: logoRepeats }, (_, repeat) =>
              logos.map((logo, index) => (
                // Aynı logo iki restorandan gelebilir: anahtar sırayı da içerir (yinelenen anahtar uyarısı, 2026-11-28).
                <span
                  key={`${repeat}-${index}-${logo.url}`}
                  aria-hidden={repeat > 0}
                  className="flex h-20 items-center gap-3.5 px-7 text-[22px] font-semibold tracking-[-0.03em] whitespace-nowrap"
                >
                  {/* feast profil fotoğrafı: yuvarlak, ad yanında. Kayan bantta hemen görünmeli: tembel yükleme yok. */}
                  <img src={logo.url} alt="" decoding="async" className="size-14 rounded-full bg-surface object-cover ring-1 ring-ink/10 sm:size-16" />
                  {logo.name}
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
                <span className="text-2xl leading-[1.05] font-medium tracking-[-0.04em] sm:text-[30px]">{t(`home.${feature.key}Title`)}</span>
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
          {THEMES.map((theme) => {
            const look = themeLook(theme);
            const preview = themePreview(theme.id);
            return (
              <div key={theme.id} className="mr-3 flex w-[300px] shrink-0 flex-col overflow-hidden rounded-lg ring-1 ring-ink/8">
                <span aria-hidden className="relative block h-60 overflow-hidden" style={{ background: look.stage }}>
                  {/* Temanın örnek ürün fotoğrafı varsa o; yoksa temanın renkleriyle menü önizlemesi. */}
                  {preview ? (
                    <img src={preview} alt="" loading="lazy" className="size-full object-cover" />
                  ) : (
                    <ThemeMenuPreview look={look} accent={theme.swatch[1]} rim={theme.swatch[1]} />
                  )}
                </span>
                {/* feast.tr tema kütüphanesi gibi: ad, temanın nitelikleri fiş olarak ve renk paleti. */}
                <span className="flex flex-col gap-3 p-4" style={{ background: look.footer }}>
                  <span className="flex items-center justify-between gap-3">
                    <span className={cn('text-[22px] font-medium tracking-[-0.03em]', look.dark ? 'text-white' : 'text-ink')}>
                      {t(`themes.${theme.id}.name`)}
                    </span>
                    <span aria-hidden className="flex gap-1">
                      {theme.swatch.map((color) => (
                        <span
                          key={color}
                          className={cn('size-5 rounded-full ring-1', look.dark ? 'ring-white/40' : 'ring-ink/20')}
                          style={{ background: color }}
                        />
                      ))}
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {t(`themes.${theme.id}.desc`)
                      .split(',')
                      .map((part) => part.trim())
                      .filter(Boolean)
                      .map((part) => (
                        <span
                          key={part}
                          className={cn(
                            'rounded-full px-2.5 py-1 font-mono text-[11px] leading-none',
                            look.dark ? 'bg-white/12 text-white/85' : 'bg-ink/8 text-ink/75',
                          )}
                        >
                          {part}
                        </span>
                      ))}
                  </span>
                </span>
              </div>
            );
          })}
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

    </>
  );
}
