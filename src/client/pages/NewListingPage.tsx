import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Check, CheckCircle2, Copy, Share } from 'lucide-react';
import { Link } from 'react-router';
import { LISTING_NEEDS, type CreateListingInput, type ListingNeed } from '../../shared/schemas';
import type { ListingDTO } from '../../shared/types';
import { Button, Card, Checkbox, Container, ErrorText, Field, Input, PageHeader, Textarea, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';
import { isNativeApp, publicWebUrl } from '../native/platform';
import { shareUrl } from '../native/share';

const initialForm = {
  restaurantName: '',
  contactName: '',
  email: '',
  phone: '',
  city: '',
  description: '',
  budget: '',
  needs: ['menu_images'] as ListingNeed[],
};

export function NewListingPage() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState(initialForm);
  const [copied, setCopied] = useState(false);

  const create = useMutation({
    mutationFn: () => {
      const body: CreateListingInput = {
        ...form,
        phone: form.phone.trim() || undefined,
        budget: form.budget.trim() || undefined,
      };
      return api<{ listing: ListingDTO; manageToken: string }>('/listings', { method: 'POST', body });
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.listings }),
  });

  const toggleNeed = (need: ListingNeed, checked: boolean) =>
    setForm((f) => ({ ...f, needs: checked ? [...f.needs, need] : f.needs.filter((n) => n !== need) }));

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  if (create.data) {
    const { listing, manageToken } = create.data;
    const manageUrl = publicWebUrl(`/listings/${listing.id}/manage?token=${manageToken}`);
    return (
      <Container className="max-w-2xl py-16">
        <Card className="p-8 text-center">
          <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
          <h1 className="mt-4 text-2xl font-extrabold">{t('listings.created.title')}</h1>
          <p className="mt-2 text-ink-muted">{t('listings.created.body')}</p>
          <div className="mt-6 text-left">
            <p className="mb-1.5 text-sm font-semibold">{t('listings.created.manageLink')}</p>
            <div className="flex gap-2">
              <Input readOnly value={manageUrl} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
              <Button
                variant="secondary"
                icon={copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                onClick={() => {
                  void navigator.clipboard?.writeText(manageUrl).then(() => setCopied(true));
                }}
              >
                {copied ? t('common.copied') : t('common.copy')}
              </Button>
              {isNativeApp && (
                <Button variant="secondary" icon={<Share className="size-4" />} onClick={() => void shareUrl(manageUrl).catch(() => undefined)}>
                  {t('common.share')}
                </Button>
              )}
            </div>
          </div>
          <Link to={`/listings/${listing.id}`} className={buttonClass('primary', 'md', 'mt-8')}>
            {t('listings.created.viewListing')}
          </Link>
        </Card>
      </Container>
    );
  }

  return (
    <Container className="max-w-3xl py-12">
      <PageHeader title={t('listings.form.title')} subtitle={t('listings.form.subtitle')} />
      <Card className="p-6 sm:p-8">
        <form onSubmit={onSubmit} className="grid gap-5 sm:grid-cols-2">
          <Field label={t('listings.form.restaurantName')} htmlFor="restaurantName">
            <Input
              id="restaurantName"
              required
              minLength={2}
              maxLength={120}
              value={form.restaurantName}
              onChange={(e) => setForm({ ...form, restaurantName: e.target.value })}
            />
          </Field>
          <Field label={t('listings.form.city')} htmlFor="city">
            <Input id="city" required minLength={2} maxLength={80} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
          </Field>
          <Field label={t('listings.form.contactName')} htmlFor="contactName">
            <Input
              id="contactName"
              required
              minLength={2}
              maxLength={80}
              autoComplete="name"
              value={form.contactName}
              onChange={(e) => setForm({ ...form, contactName: e.target.value })}
            />
          </Field>
          <Field label={t('listings.form.phone')} htmlFor="phone" optional={t('common.optional')}>
            <Input id="phone" type="tel" maxLength={30} autoComplete="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          </Field>
          <Field label={t('listings.form.email')} htmlFor="email" hint={t('listings.form.emailNote')} className="sm:col-span-2">
            <Input
              id="email"
              type="email"
              required
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label={t('listings.form.description')} htmlFor="description" className="sm:col-span-2">
            <Textarea
              id="description"
              required
              minLength={10}
              maxLength={2000}
              rows={5}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={t('listings.form.descriptionPlaceholder')}
            />
          </Field>
          <Field label={t('listings.form.needs')}>
            <div className="flex flex-col gap-2.5 pt-1">
              {LISTING_NEEDS.map((need) => (
                <Checkbox
                  key={need}
                  label={t(`listings.needs.${need}`)}
                  checked={form.needs.includes(need)}
                  onChange={(e) => toggleNeed(need, e.target.checked)}
                />
              ))}
            </div>
          </Field>
          <Field label={t('listings.form.budget')} htmlFor="budget" optional={t('common.optional')}>
            <Input
              id="budget"
              maxLength={60}
              value={form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
              placeholder={t('listings.form.budgetPlaceholder')}
            />
          </Field>

          <div className="flex flex-col gap-3 sm:col-span-2">
            <ErrorText>{errorText(create.error)}</ErrorText>
            <Button type="submit" size="lg" loading={create.isPending} disabled={form.needs.length === 0} className="sm:self-start">
              {t('listings.form.submit')}
            </Button>
          </div>
        </form>
      </Card>
    </Container>
  );
}
