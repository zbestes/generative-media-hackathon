import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Megaphone, Plus } from 'lucide-react';
import { FEAST_CAMPAIGN_DESCRIPTION_MAX, FEAST_CAMPAIGN_TITLE_MAX, canPublishFeastMedia } from '../../../shared/feast';
import type { ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { Button, Card, EmptyState, ErrorText, Field, Input, Textarea } from '../ui';
import { CampaignCard } from './CampaignCard';

const emptyForm = { title: '', description: '', startsAt: '', endsAt: '' };

export function CampaignsTab({ project }: { project: ProjectDetailDTO }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState(emptyForm);
  // Akordeon: aynı anda tek kampanya açık. null = ilk kampanya açık, '' = hepsi kapalı.
  const [openCampaignId, setOpenCampaignId] = useState<string | null>(null);

  const create = useMutation({
    mutationFn: () =>
      api<{ campaign: { id: string } }>(`/projects/${project.id}/campaigns`, {
        method: 'POST',
        body: {
          title: form.title,
          description: form.description || undefined,
          startsAt: form.startsAt || undefined,
          endsAt: form.endsAt || undefined,
        },
      }),
    onSuccess: ({ campaign }) => {
      setForm(emptyForm);
      // Yeni kampanya açık gelir; diğerleri kapanır.
      setOpenCampaignId(campaign.id);
      return queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) });
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t('campaigns.newTitle')}</h2>
        <p className="mb-5 text-sm text-ink-muted">{t('campaigns.newSubtitle')}</p>
        <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
          <Field label={t('campaigns.title')} htmlFor="campaign-title" className="md:col-span-2">
            <Input
              id="campaign-title"
              required
              minLength={2}
              maxLength={FEAST_CAMPAIGN_TITLE_MAX}
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder={t('campaigns.titlePlaceholder')}
            />
          </Field>
          <Field label={t('campaigns.description')} optional={t('common.optional')} className="md:col-span-2">
            <Textarea
              rows={2}
              maxLength={FEAST_CAMPAIGN_DESCRIPTION_MAX}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </Field>
          <Field label={t('campaigns.startsAt')} hint={t('campaigns.datesHint')}>
            <Input type="date" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
          </Field>
          <Field label={t('campaigns.endsAt')}>
            <Input
              type="date"
              min={form.startsAt || undefined}
              value={form.endsAt}
              onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
            />
          </Field>
          <div className="flex flex-col gap-3 md:col-span-2">
            {create.error && <ErrorText>{errorText(create.error)}</ErrorText>}
            <Button type="submit" className="self-start" icon={<Plus className="size-4" />} loading={create.isPending}>
              {t('campaigns.create')}
            </Button>
          </div>
        </form>
      </Card>

      {project.campaigns.length === 0 ? (
        <EmptyState icon={<Megaphone className="size-5" />} title={t('campaigns.empty')} />
      ) : (
        project.campaigns.map((campaign) => (
          <CampaignCard
            key={campaign.id}
            projectId={project.id}
            campaign={campaign}
            canPublishMedia={canPublishFeastMedia(project.feastAccess)}
            open={campaign.id === (openCampaignId ?? project.campaigns[0]?.id)}
            onToggle={() => setOpenCampaignId((current) => ((current ?? project.campaigns[0]?.id) === campaign.id ? '' : campaign.id))}
          />
        ))
      )}
    </div>
  );
}
