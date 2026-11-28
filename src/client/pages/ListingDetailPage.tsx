import { ArrowLeft, Lock, Mail, MapPin, Phone, User, Wallet } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Badge, Card, Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { formatDate } from '../lib/format';
import { useListing, useMe } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function ListingDetailPage() {
  const { id = '' } = useParams();
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const { data: user } = useMe();
  const { data: listing, isLoading, error } = useListing(id);

  return (
    <Container className="max-w-4xl py-12">
      <Link to="/listings" className={buttonClass('ghost', 'sm', 'mb-6 -ml-3')}>
        <ArrowLeft className="size-4" />
        {t('listings.backToList')}
      </Link>

      {isLoading ? (
        <PageLoader />
      ) : error || !listing ? (
        <ErrorText>{errorText(error)}</ErrorText>
      ) : (
        <div className="grid gap-6 md:grid-cols-[1fr_300px]">
          <Card className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={listing.status === 'open' ? 'success' : 'neutral'}>
                {listing.status === 'open' ? t('listings.statusOpen') : t('listings.statusClosed')}
              </Badge>
              <span className="text-xs text-ink/40">{t('listings.postedAt', { date: formatDate(listing.createdAt, locale) })}</span>
            </div>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight">{listing.restaurantName}</h1>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-muted">
              <MapPin className="size-4" />
              {listing.city}
            </p>
            <p className="mt-6 leading-relaxed whitespace-pre-line">{listing.description}</p>

            <div className="mt-8 grid gap-4 sm:grid-cols-2">
              <div>
                <p className="mb-2 text-xs font-semibold tracking-wider text-ink/40 uppercase">{t('listings.needsLabel')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {listing.needs.map((need) => (
                    <Badge key={need} tone="brand">
                      {t(`listings.needs.${need}`)}
                    </Badge>
                  ))}
                </div>
              </div>
              {listing.budget && (
                <div>
                  <p className="mb-2 text-xs font-semibold tracking-wider text-ink/40 uppercase">{t('listings.budget')}</p>
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Wallet className="size-4 text-brand" />
                    {listing.budget}
                  </p>
                </div>
              )}
            </div>
          </Card>

          <Card className="h-fit p-6">
            <p className="text-xs font-semibold tracking-wider text-ink/40 uppercase">{t('listings.contact')}</p>
            <p className="mt-3 flex items-center gap-2 text-sm">
              <User className="size-4 text-brand" />
              <span className="text-ink-muted">{t('listings.contactPerson')}:</span> {listing.contactName}
            </p>

            {user && listing.email ? (
              <div className="mt-4 flex flex-col gap-3">
                <p className="flex items-center gap-2 text-sm break-all">
                  <Mail className="size-4 shrink-0 text-brand" />
                  {listing.email}
                </p>
                {listing.phone && (
                  <p className="flex items-center gap-2 text-sm">
                    <Phone className="size-4 shrink-0 text-brand" />
                    {listing.phone}
                  </p>
                )}
                <a
                  href={`mailto:${listing.email}?subject=${encodeURIComponent(`feast-lens — ${listing.restaurantName}`)}`}
                  className={buttonClass('primary', 'md', 'mt-2')}
                >
                  <Mail className="size-4" />
                  {t('listings.sendEmail')}
                </a>
              </div>
            ) : (
              <div className="mt-4 rounded-xl bg-surface p-4 text-sm ring-1 ring-ink/8">
                <p className="flex gap-2 text-ink-muted">
                  <Lock className="mt-0.5 size-4 shrink-0" />
                  {t('listings.contactLoginRequired')}
                </p>
                <Link to={`/login?next=${encodeURIComponent(`/listings/${listing.id}`)}`} className={buttonClass('dark', 'sm', 'mt-3 w-full')}>
                  {t('nav.login')}
                </Link>
              </div>
            )}
          </Card>
        </div>
      )}
    </Container>
  );
}
