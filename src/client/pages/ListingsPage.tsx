import { ArrowRight, MapPin, Plus, Store } from 'lucide-react';
import { Link } from 'react-router';
import { Badge, Card, Container, EmptyState, ErrorText, PageHeader, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { formatDate } from '../lib/format';
import { useListings } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function ListingsPage() {
  const { t, locale } = useI18n();
  const errorText = useErrorText();
  const { data: listings, isLoading, error } = useListings();

  return (
    <Container className="py-12">
      <PageHeader
        title={t('listings.title')}
        subtitle={t('listings.subtitle')}
        actions={
          <Link to="/listings/new" className={buttonClass('primary')}>
            <Plus className="size-4" />
            {t('nav.newListing')}
          </Link>
        }
      />

      {isLoading ? (
        <PageLoader />
      ) : error ? (
        <ErrorText>{errorText(error)}</ErrorText>
      ) : !listings?.length ? (
        <EmptyState
          icon={<Store className="size-5" />}
          title={t('listings.empty')}
          action={
            <Link to="/listings/new" className={buttonClass('primary')}>
              {t('listings.emptyCta')}
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((listing) => (
            <Link key={listing.id} to={`/listings/${listing.id}`} className="group">
              <Card className="flex h-full flex-col p-5 transition group-hover:-translate-y-0.5 group-hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-bold group-hover:text-brand">{listing.restaurantName}</h2>
                  <ArrowRight className="size-4 shrink-0 text-ink/30 transition group-hover:translate-x-0.5 group-hover:text-brand" />
                </div>
                <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                  <MapPin className="size-3.5" />
                  {listing.city}
                </p>
                <p className="mt-3 line-clamp-3 text-sm text-ink-muted">{listing.description}</p>
                <div className="mt-auto flex flex-wrap gap-1.5 pt-4">
                  {listing.needs.map((need) => (
                    <Badge key={need} tone="brand">
                      {t(`listings.needs.${need}`)}
                    </Badge>
                  ))}
                </div>
                <p className="mt-3 text-xs text-ink/40">{t('listings.postedAt', { date: formatDate(listing.createdAt, locale) })}</p>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}
