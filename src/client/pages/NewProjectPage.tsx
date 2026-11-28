import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Eye, EyeOff, Link2 } from 'lucide-react';
import { Link, useNavigate } from 'react-router';
import type { ProjectDetailDTO } from '../../shared/types';
import { Button, Card, Container, ErrorText, Field, Input, PageHeader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useHealth } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function NewProjectPage() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: health } = useHealth();
  const [form, setForm] = useState({ name: '', feastApiKey: '' });
  const [showKey, setShowKey] = useState(false);

  const create = useMutation({
    mutationFn: () => api<{ project: ProjectDetailDTO }>('/projects', { method: 'POST', body: form }),
    onSuccess: ({ project }) => {
      queryClient.setQueryData(queryKeys.project(project.id), project);
      void queryClient.invalidateQueries({ queryKey: queryKeys.projects, exact: true });
      navigate(`/app/projects/${project.id}`);
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <Container className="max-w-2xl py-12">
      <Link to="/app" className={buttonClass('ghost', 'sm', 'mb-6 -ml-3')}>
        <ArrowLeft className="size-4" />
        {t('dashboard.title')}
      </Link>
      <PageHeader title={t('newProject.title')} subtitle={t('newProject.subtitle')} />
      <Card className="p-6 sm:p-8">
        <form onSubmit={onSubmit} className="flex flex-col gap-5">
          <Field label={t('newProject.name')} htmlFor="project-name">
            <Input
              id="project-name"
              required
              minLength={2}
              maxLength={80}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={t('newProject.namePlaceholder')}
            />
          </Field>
          <Field
            label={t('newProject.apiKey')}
            htmlFor="feast-key"
            hint={
              <>
                {t('newProject.apiKeyHelp')}
                {health?.feastMode === 'mock' && <span className="mt-1 block text-amber-700">{t('newProject.apiKeyMockHelp')}</span>}
              </>
            }
          >
            <div className="relative">
              <Input
                id="feast-key"
                required
                minLength={4}
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={form.feastApiKey}
                onChange={(e) => setForm({ ...form, feastApiKey: e.target.value })}
                className="pr-10 font-mono"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                className="absolute inset-y-0 right-0 grid w-10 place-items-center text-ink/40 hover:text-ink"
                aria-label="toggle key visibility"
              >
                {showKey ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
          </Field>

          <ErrorText>{errorText(create.error)}</ErrorText>

          <Button type="submit" size="lg" icon={<Link2 className="size-4" />} loading={create.isPending} className="self-start">
            {t('newProject.submit')}
          </Button>
        </form>
      </Card>
    </Container>
  );
}
