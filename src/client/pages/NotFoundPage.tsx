import { Link } from 'react-router';
import { Container, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';

export function NotFoundPage() {
  const { t } = useI18n();
  return (
    <Container className="flex flex-col items-center py-24 text-center">
      <p className="text-7xl font-extrabold text-brand">404</p>
      <h1 className="mt-4 text-2xl font-extrabold">{t('notFound.title')}</h1>
      <p className="mt-2 text-ink-muted">{t('notFound.body')}</p>
      <Link to="/" className={buttonClass('dark', 'md', 'mt-8')}>
        {t('notFound.home')}
      </Link>
    </Container>
  );
}
