import { ArrowRight, MapPin, Plus, Store } from 'lucide-react';
import { Link } from 'react-router';
import { FoodStrip } from '../components/FoodStrip';
import { Badge, Container, EmptyState, ErrorText, Leader, PageHeader, PageLoader, buttonClass } from '../components/ui';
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
              <article className="flex h-full flex-col overflow-hidden rounded-lg bg-surface transition-colors group-hover:bg-sunken">
                <FoodStrip seed={listing.id} className="h-[130px]" />
                <div className="flex grow flex-col gap-3 p-5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[22px] leading-tight font-medium tracking-[-0.03em]">{listing.restaurantName}</h2>
                  <Badge tone={listing.status === 'open' ? 'success' : 'neutral'} className="mt-1 shrink-0 uppercase">
                    {listing.status === 'open' ? t('listings.statusOpen') : t('listings.statusClosed')}
                  </Badge>
                </div>
                <p className="flex items-center gap-1 font-mono text-xs text-ink-muted">
                  <MapPin className="size-3.5" />
                  {listing.city} · {formatDate(listing.createdAt, locale)}
                </p>
                <p className="line-clamp-3 text-ink-muted">{listing.description}</p>
                <ul className="flex flex-wrap gap-1.5">
                  {listing.needs.map((need) => (
                    <li key={need} className="rounded-sm bg-white px-2 py-1 font-mono text-xs">
                      {t(`listings.needs.${need}`)}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto flex items-baseline gap-2 border-t border-dashed border-ink/30 pt-3 text-sm">
                  {listing.budget && (
                    <>
                      <span className="text-ink-muted">{t('listings.budget')}</span>
                      <Leader />
                      <span className="font-mono font-medium">{listing.budget}</span>
                    </>
                  )}
                  <ArrowRight className="ml-auto size-4 shrink-0 self-center text-ink/40 transition group-hover:translate-x-0.5 group-hover:text-brand-text" />
                </div>
                </div>
              </article>
            </Link>
          ))}
        </div>
      )}
    </Container>
  );
}
