import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import type { UserDTO } from '../../shared/types';
import { LogoMark } from '../components/Logo';
import { Plate } from '../components/Plate';
import { Ticket } from '../components/Ticket';
import { Button, ErrorText, Field, Input } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { foodPhoto } from '../lib/food';
import { queryClient, queryKeys } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';
import { isNativeApp } from '../native/platform';

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = params.get('next');
  const isRegister = mode === 'register';
  // Yeni kayıt olan restoran sahibi doğrudan feast hesabını bağlayacağı sayfaya gider.
  const fallback = isRegister ? '/app/projects/new' : '/app';
  const safeNext = next && next.startsWith('/') && !next.startsWith('//') ? next : fallback;
  const [form, setForm] = useState({ name: '', email: '', password: '' });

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
    <div className="grid lg:min-h-[720px] lg:grid-cols-2">
      {/* Sol yarı: ana sayfa kahramanıyla aynı dil. Koyu zemin, kenardan taşan büyük tabak, sipariş fişi. */}
      <section className="relative flex flex-col gap-6 overflow-hidden bg-night p-12 text-white max-lg:hidden">
        <h2 className="max-w-md text-[clamp(36px,4vw,56px)] leading-none font-medium tracking-[-0.04em]">{t('home.featuresTitle')}</h2>
        <div aria-hidden>
          <img
            src={foodPhoto('kebap')}
            alt=""
            className="absolute -right-28 -bottom-28 size-[460px] animate-turntable rounded-full object-cover shadow-[0_0_0_12px_var(--color-brand)] motion-reduce:animate-none"
          />
          <Plate src={foodPhoto('meze')} className="absolute right-[250px] bottom-[250px] size-32 ring-[6px] ring-night" />
          <Plate src={foodPhoto('tatli')} className="absolute right-[60px] bottom-[370px] size-20 ring-[5px] ring-night" />
        </div>
        <Ticket title={t('home.productTag')} className="relative mt-auto w-[min(270px,100%)]">
          <span className="text-ink-muted">
            {t('generation.status.queued')} → {t('generation.status.running')} → {t('generation.status.completed')}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="size-2 bg-brand" />
            {t('products.publish')}
          </span>
        </Ticket>
      </section>

      <div className="flex items-center justify-center px-4 py-16 sm:px-12">
      <div className="w-full max-w-md">
        {/* Web'de logo üst menüdedir; uygulamada üst menü native çubuk olduğu için logo formun üstünde durur. */}
        {isNativeApp && <LogoMark className="mb-8 h-14" />}
        <h1 className="text-[28px] leading-none font-medium tracking-[-0.04em] sm:text-[40px]">{isRegister ? t('auth.registerTitle') : t('auth.loginTitle')}</h1>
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
          <Link to={switchHref} className="font-semibold text-brand-text hover:underline">
            {isRegister ? t('nav.login') : t('nav.register')}
          </Link>
        </p>
      </div>
      </div>
    </div>
  );
}
