import { Link } from 'react-router';
import { Plate } from '../components/Plate';
import { Container, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="tabletop">
      <Container className="flex flex-wrap items-center gap-14 py-24">
        <div className="flex min-w-0 flex-[3_1_420px] flex-col items-start gap-4">
          <p className="bg-ink px-2 py-0.5 font-mono text-xs text-white">404</p>
          <h1 className="bg-white text-[clamp(32px,7vw,104px)] leading-[0.95] font-medium tracking-[-0.05em]">{t('notFound.title')}</h1>
          <p className="max-w-md bg-white px-2 py-1.5 text-lg text-ink-muted">{t('notFound.body')}</p>
          <Link to="/" className={buttonClass('primary', 'lg', 'mt-2')}>
            {t('notFound.home')}
          </Link>
        </div>
        {/* Boş tabak: burada servis edilecek bir sayfa yok. */}
        <div aria-hidden className="flex min-w-0 flex-[2_1_300px] justify-center">
          <Plate className="aspect-square w-[min(340px,100%)]" />
        </div>
      </Container>
    </div>
  );
}
