import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { UserDTO } from '../../shared/types';
import { LogoMark } from '../components/Logo';
import { Button, Card, Container, ErrorText, Field, Input } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : '/app';
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const isRegister = mode === 'register';

  const submit = useMutation({
    mutationFn: () =>
      api<{ user: UserDTO }>(isRegister ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: isRegister ? form : { email: form.email, password: form.password },
      }),
    onSuccess: ({ user }) => {
      queryClient.setQueryData(queryKeys.me, user);
      navigate(safeNext, { replace: true });
    },
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  const switchHref = `${isRegister ? '/login' : '/register'}${next ? `?next=${encodeURIComponent(next)}` : ''}`;

  return (
    <Container className="flex justify-center py-16">
      <Card className="w-full max-w-md p-8">
        <LogoMark className="size-10" />
        <h1 className="mt-6 text-2xl font-extrabold tracking-tight">{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h1>
        <p className="mt-1 text-sm text-ink-muted">{isRegister ? t('auth.registerSubtitle') : t('auth.loginSubtitle')}</p>

        <form onSubmit={onSubmit} className="mt-8 flex flex-col gap-4">
          {isRegister && (
            <Field label={t('auth.name')} htmlFor="name">
              <Input
                id="name"
                autoComplete="name"
                required
                minLength={2}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
          )}
          <Field label={t('auth.email')} htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label={t('auth.password')} htmlFor="password" hint={isRegister ? t('auth.passwordHint') : undefined}>
            <Input
              id="password"
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              required
              minLength={isRegister ? 8 : 1}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </Field>

          <ErrorText>{errorText(submit.error)}</ErrorText>

          <Button type="submit" size="lg" loading={submit.isPending} className="mt-2">
            {isRegister ? t('auth.submitRegister') : t('auth.submitLogin')}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-ink-muted">
          {isRegister ? t('auth.haveAccount') : t('auth.noAccount')}{' '}
          <Link to={switchHref} className="font-semibold text-brand hover:underline">
            {isRegister ? t('nav.login') : t('nav.register')}
          </Link>
        </p>
      </Card>
    </Container>
  );
}
