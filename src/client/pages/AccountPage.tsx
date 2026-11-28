import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, Eye, EyeOff, KeyRound, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import type { UserDTO } from '../../shared/types';
import { Badge, Button, Card, Container, ErrorText, Field, Input, PageHeader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useHealth, useMe } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

/** Hesap ayarları: kullanıcının kendi fal API anahtarı (üretimler onun fal hesabından ödenir). */
export function AccountPage() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const { data: user } = useMe();
  const { data: health } = useHealth();
  const [falApiKey, setFalApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const onUser = (next: UserDTO, message: string) => {
    queryClient.setQueryData(queryKeys.me, next);
    setFalApiKey('');
    setNotice(message);
  };

  const save = useMutation({
    mutationFn: () => api<{ user: UserDTO }>('/account/fal-key', { method: 'PUT', body: { falApiKey } }),
    onMutate: () => setNotice(null),
    onSuccess: ({ user: next }) => onUser(next, t('account.saved')),
  });
  const remove = useMutation({
    mutationFn: () => api<{ user: UserDTO }>('/account/fal-key', { method: 'DELETE' }),
    onMutate: () => setNotice(null),
    onSuccess: ({ user: next }) => onUser(next, t('account.removed')),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const onRemove = () => {
    if (window.confirm(t('account.removeConfirm'))) remove.mutate();
  };

  const hint = user?.falApiKeyHint ?? null;

  return (
    <Container className="max-w-2xl py-12">
      <Link to="/app" className={buttonClass('ghost', 'sm', 'mb-6 -ml-3')}>
        <ArrowLeft className="size-4" />
        {t('dashboard.title')}
      </Link>
      <PageHeader title={t('account.title')} subtitle={t('account.subtitle')} />
      <Card className="p-6 sm:p-8">
        <div className="mb-6 flex flex-wrap items-center gap-3 border-b border-dashed border-ink/30 pb-5">
          <KeyRound className="size-4 text-ink-muted" />
          {hint ? (
            <>
              <span className="text-sm font-semibold">{t('account.falKeySaved')}</span>
              <Badge tone="success">{hint}</Badge>
              <Button
                type="button"
                variant="danger"
                size="sm"
                icon={<Trash2 className="size-4" />}
                loading={remove.isPending}
                onClick={onRemove}
                className="ml-auto"
              >
                {t('account.remove')}
              </Button>
            </>
          ) : (
            <span className="text-sm text-ink-muted">{t('account.falKeyNone')}</span>
          )}
        </div>

        <form onSubmit={onSubmit} className="flex flex-col gap-5">
          <Field
            label={hint ? t('account.falKeyReplace') : t('account.falKey')}
            htmlFor="fal-key"
            hint={
              <>
                {t('account.falKeyHelp')}
                {health?.falMode === 'mock' && <span className="mt-1 block text-amber-700">{t('account.falKeyMockHelp')}</span>}
              </>
            }
          >
            <div className="relative">
              <Input
                id="fal-key"
                required
                minLength={10}
                maxLength={256}
                type={showKey ? 'text' : 'password'}
                autoComplete="off"
                spellCheck={false}
                value={falApiKey}
                onChange={(e) => setFalApiKey(e.target.value)}
                placeholder="key_id:key_secret"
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

          <ErrorText>{errorText(save.error ?? remove.error)}</ErrorText>
          {notice && (
            <p role="status" className="text-sm text-ink-muted">
              {notice}
            </p>
          )}

          <Button type="submit" size="lg" icon={<KeyRound className="size-4" />} loading={save.isPending} className="self-start">
            {t('account.save')}
          </Button>
        </form>
      </Card>
    </Container>
  );
}
