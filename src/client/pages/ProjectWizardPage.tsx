import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { canPublishFeastMedia } from '../../shared/feast';
import type { GenerationDTO } from '../../shared/types';
import { GenerateStep } from '../components/wizard/GenerateStep';
import { PhotoStep } from '../components/wizard/PhotoStep';
import { ProductStep } from '../components/wizard/ProductStep';
import { RestaurantImagesSection } from '../components/wizard/RestaurantImagesSection';
import { ReviewStep } from '../components/wizard/ReviewStep';
import { Stepper } from '../components/wizard/Stepper';
import { StyleStep } from '../components/wizard/StyleStep';
import {
  WIZARD_STEPS,
  clearWizardState,
  initialWizardState,
  loadWizardState,
  saveWizardState,
  wizardRequest,
  type WizardState,
  type WizardStep,
} from '../components/wizard/state';
import { Button, Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

/**
 * Hiç bilmeyen kullanıcılar (ör. restoran sahibi) için adım adım menü fotoğrafı akışı:
 * yemekleri seç → (isteğe bağlı) fotoğraf yükle → görünüm seç → oluştur → beğendiklerini menüye ekle.
 */
export function ProjectWizardPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: project, isLoading, error } = useProject(id);
  const [state, setState] = useState<WizardState>(() => loadWizardState(id) ?? initialWizardState);

  // Gövdeli yazım şart: yeni tarayıcılarda window.scrollTo bir Promise döndürür ve React onu temizleme fonksiyonu sanar.
  useEffect(() => {
    saveWizardState(id, state);
  }, [id, state]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.step]);

  const update = (patch: Partial<WizardState>) => setState((prev) => ({ ...prev, ...patch }));
  const goTo = (step: WizardStep) => update({ step });

  const generate = useMutation({
    mutationFn: () =>
      api<{ generations: GenerationDTO[] }>(`/projects/${id}/products/generate`, {
        method: 'POST',
        body: { request: wizardRequest(state), productIds: state.productIds },
      }),
    onSuccess: async ({ generations }) => {
      // Başlangıç anı sunucunun saatinden alınır (tarayıcı saati kayık olabilir). Önceki denemeler korunur.
      const firstCreated = generations.map((g) => g.createdAt).sort()[0] ?? new Date().toISOString();
      update({ step: 'review', startedAt: state.startedAt ?? firstCreated });
      await queryClient.invalidateQueries({ queryKey: queryKeys.project(id) });
    },
  });

  if (isLoading) return <PageLoader />;
  if (error || !project) {
    return (
      <Container className="py-12">
        <ErrorText>{errorText(error)}</ErrorText>
      </Container>
    );
  }

  // feast senkronundan sonra menüden kalkan ürünler seçimden düşer; sıra menü sırasıdır.
  const selected = project.products.filter((p) => state.productIds.includes(p.id));
  const step: WizardStep = selected.length === 0 && state.step !== 'products' ? 'products' : state.step;
  const stepIndex = WIZARD_STEPS.indexOf(step);

  const restart = () => {
    clearWizardState(id);
    setState(initialWizardState);
  };
  const finish = () => {
    clearWizardState(id);
    navigate(`/app/projects/${id}/menu`);
  };

  const next = () => {
    if (step === 'generate') generate.mutate();
    else goTo(WIZARD_STEPS[stepIndex + 1]);
  };
  const canNext = step === 'products' ? selected.length > 0 : true;

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <Container className="flex max-w-[1100px] flex-1 flex-col gap-8 py-8">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('wizard.title')}</p>
              <p className="truncate text-lg font-medium tracking-[-0.02em]">{project.restaurant.name}</p>
            </div>
            <Link to={`/app/projects/${id}/menu`} className={buttonClass('ghost', 'sm')}>
              <X className="size-4" />
              {t('wizard.exit')}
            </Link>
          </div>
          <Stepper
            steps={WIZARD_STEPS}
            current={step}
            label={(s) => t(`wizard.steps.${s}`)}
            title={t('wizard.title')}
            onSelect={goTo}
            maxReachable={state.startedAt ? 'review' : step}
          />
        </div>

        <div className="flex-1">
          {step === 'products' && (
            <ProductStep products={project.products} selected={state.productIds} onChange={(productIds) => update({ productIds })} />
          )}
          {step === 'photos' && <PhotoStep projectId={id} products={selected} />}
          {step === 'style' && (
            <StyleStep themeId={state.themeId} onChange={update}>
              <RestaurantImagesSection projectId={id} venue={state.venue} logo={state.logo} onChange={update} />
            </StyleStep>
          )}
          {step === 'generate' && (
            <GenerateStep products={selected} themeId={state.themeId} venueCount={state.venue.length} hasLogo={Boolean(state.logo)} />
          )}
          {step === 'review' && (
            <ReviewStep
              projectId={id}
              products={selected}
              startedAt={state.startedAt}
              request={wizardRequest(state)}
              canPublish={canPublishFeastMedia(project.feastAccess)}
              onChangeStyle={() => goTo('style')}
              onRestart={restart}
              onFinish={finish}
            />
          )}
        </div>
      </Container>

      {/* Alt gezinme çubuğu: her adımda tek ve belirgin bir sonraki eylem. İnceleme adımının kendi eylemleri var. */}
      {step !== 'review' && (
        <div className="sticky bottom-(--native-bottom) z-20 border-t border-line bg-white/95 backdrop-blur">
          <Container className="flex max-w-[1100px] flex-col gap-2 py-3">
            {generate.error && <ErrorText>{errorText(generate.error)}</ErrorText>}
            <div className="flex items-center gap-3">
              {stepIndex > 0 ? (
                <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => goTo(WIZARD_STEPS[stepIndex - 1])}>
                  {t('wizard.back')}
                </Button>
              ) : (
                <span />
              )}
              <span className="ml-auto hidden font-mono text-xs text-ink-muted sm:inline">
                {t('wizard.stepOf', { current: stepIndex + 1, total: WIZARD_STEPS.length })}
              </span>
              <Button
                size="lg"
                className="ml-auto sm:ml-0"
                disabled={!canNext}
                loading={generate.isPending}
                icon={step === 'generate' ? <Sparkles className="size-4" /> : undefined}
                onClick={next}
              >
                {step === 'generate' ? t('wizard.generate.cta') : t('wizard.next')}
                {step !== 'generate' && <ArrowRight className="size-4" />}
              </Button>
            </div>
          </Container>
        </div>
      )}
    </div>
  );
}
