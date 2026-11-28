import { useMutation } from '@tanstack/react-query';
import { CheckCircle2, KeyRound } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import type { ListingDTO } from '../../shared/types';
import { Badge, Button, Card, Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useListing } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

/** Hesapsız ilan sahibinin, gizli token içeren bağlantıyla ilanını kapatıp açtığı sayfa. */
export function ListingManagePage() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const { t } = useI18n();
  const errorText = useErrorText();
  const { data: listing, isLoading, error } = useListing(id);

  const update = useMutation({
    mutationFn: (status: 'open' | 'closed') =>
      api<{ listing: ListingDTO }>(`/listings/${id}/status`, { method: 'PATCH', body: { token, status } }),
    onSuccess: ({ listing: updated }) => {
      queryClient.setQueryData(queryKeys.listing(id), (prev: ListingDTO | undefined) => ({ ...prev, ...updated }));
      return queryClient.invalidateQueries({ queryKey: queryKeys.listings, exact: true });
    },
  });

  return (
    <Container className="max-w-xl py-16">
      <Card className="p-8">
        <span className="grid size-11 place-items-center rounded-xl bg-brand-soft text-brand-text">
          <KeyRound className="size-5" />
        </span>
        <h1 className="mt-4 text-3xl font-medium tracking-[-0.04em]">{t('listings.manage.title')}</h1>

        {!token ? (
          <p className="mt-3 text-ink-muted">{t('listings.manage.missingToken')}</p>
        ) : isLoading ? (
          <PageLoader />
        ) : error || !listing ? (
          <div className="mt-4">
            <ErrorText>{errorText(error)}</ErrorText>
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            <div>
              <p className="text-[22px] font-medium tracking-[-0.03em]">{listing.restaurantName}</p>
              <p className="mt-1 flex items-center gap-2 text-sm text-ink-muted">
                {t('listings.manage.currentStatus')}:
                <Badge tone={listing.status === 'open' ? 'success' : 'neutral'}>
                  {listing.status === 'open' ? t('listings.statusOpen') : t('listings.statusClosed')}
                </Badge>
              </p>
            </div>

            {update.isSuccess && (
              <p className="flex items-center gap-2 rounded-sm bg-ink px-3 py-2.5 text-sm text-white">
                <CheckCircle2 className="size-4 text-lime" />
                {t('listings.manage.updated')}
              </p>
            )}
            <ErrorText>{errorText(update.error)}</ErrorText>

            <div className="flex flex-wrap gap-2">
              {listing.status === 'open' ? (
                <Button variant="dark" loading={update.isPending} onClick={() => update.mutate('closed')}>
                  {t('listings.manage.close')}
                </Button>
              ) : (
                <Button loading={update.isPending} onClick={() => update.mutate('open')}>
                  {t('listings.manage.reopen')}
                </Button>
              )}
              <Link to={`/listings/${listing.id}`} className={buttonClass('secondary')}>
                {t('listings.created.viewListing')}
              </Link>
            </div>
          </div>
        )}
      </Card>
    </Container>
  );
}
