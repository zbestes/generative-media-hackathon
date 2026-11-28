import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Sparkles, X } from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { canPublishFeastMedia } from '../../shared/feast';
import type { CampaignDTO, GenerationDTO } from '../../shared/types';
import { CampaignDetailsStep } from '../components/wizard/CampaignDetailsStep';
import { CampaignDishesStep } from '../components/wizard/CampaignDishesStep';
import { CampaignFormatStep } from '../components/wizard/CampaignFormatStep';
import { CampaignReviewStep } from '../components/wizard/CampaignReviewStep';
import { CampaignSummaryStep } from '../components/wizard/CampaignSummaryStep';
import { Stepper } from '../components/wizard/Stepper';
import { StyleStep } from '../components/wizard/StyleStep';
import {
  CAMPAIGN_WIZARD_STEPS,
  campaignBody,
  campaignRequest,
  clearCampaignWizardState,
  createCampaignWizardState,
  detailsError,
  loadCampaignWizardState,
  saveCampaignWizardState,
  videoOptions,
  type CampaignWizardState,
  type CampaignWizardStep,
  type VideoTraits,
} from '../components/wizard/campaignState';
import { useKindModels } from '../components/generation/ModelPicker';
import { Button, Container, ErrorText, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { ApiError, api } from '../lib/api';
import { queryClient, queryKeys, useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

/**
 * Hiç bilmeyen kullanıcılar için adım adım kampanya akışı:
 * kampanya → (isteğe bağlı) öne çıkan yemekler → görünüm → format → oluştur → seç ve feast'e ekle.
 */
export function CampaignWizardPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: project, isLoading, error } = useProject(id);
  const [state, setState] = useState<CampaignWizardState>(() => loadCampaignWizardState(id) ?? createCampaignWizardState());
  // Varsayılan video modeli görsel istiyor mu / ses üretebiliyor mu: zincirleme ve ses seçeneği buna göre.
  const { defaultModel: videoModel } = useKindModels('campaign_video', '');
  const videoTraits: VideoTraits = {
    fromImage: videoModel?.capabilities.requiresImage ?? false,
    audio: videoModel?.producesAudio ?? false,
  };

  // Gövdeli yazım şart: yeni tarayıcılarda window.scrollTo bir Promise döndürür ve React onu temizleme fonksiyonu sanar.
  useEffect(() => {
    saveCampaignWizardState(id, state);
  }, [id, state]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.step]);

  const update = (patch: Partial<CampaignWizardState>) => setState((prev) => ({ ...prev, ...patch }));
  const goTo = (step: CampaignWizardStep) => update({ step });

  const create = useMutation({
    mutationFn: async () => {
      const body = campaignBody(state);
      // İlk seferde oluştur; geri dönülüp düzenlendiyse aynı kampanyayı güncelle (kopya oluşmasın).
      let campaign: CampaignDTO | null = null;
      if (state.campaignId) {
        try {
          campaign = (await api<{ campaign: CampaignDTO }>(`/projects/${id}/campaigns/${state.campaignId}`, { method: 'PATCH', body })).campaign;
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) throw err; // kampanya bu arada silinmiş: yenisini aç
        }
      }
      campaign ??= (await api<{ campaign: CampaignDTO }>(`/projects/${id}/campaigns`, { method: 'POST', body })).campaign;

      const base = `/projects/${id}/campaigns/${campaign.id}`;
      const request = campaignRequest(state);
      if (state.wantImage) {
        await api<{ generation: GenerationDTO }>(`${base}/generate`, { method: 'POST', body: { kind: 'image', request } });
      }
      // Video görselden üretilecekse (image-to-video model) inceleme adımı görsel hazır olunca başlatır;
      // aksi halde (yalnız video istendi ya da model görsel kullanmıyor) hemen başlar.
      const startVideoNow = state.wantVideo && (!state.wantImage || !videoTraits.fromImage);
      if (startVideoNow) {
        await api<{ generation: GenerationDTO }>(`${base}/generate`, {
          method: 'POST',
          body: { kind: 'video', request, video: videoOptions(state, videoTraits) },
        });
      }
      return { campaignId: campaign.id, startVideoNow };
    },
    onSuccess: async ({ campaignId, startVideoNow }) => {
      update({ step: 'review', campaignId, videoStarted: startVideoNow });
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

  const step = state.step;
  const stepIndex = CAMPAIGN_WIZARD_STEPS.indexOf(step);
  const dishes = project.products.filter((p) => state.productIds.includes(p.id));
  const campaign = project.campaigns.find((c) => c.id === state.campaignId);
  const { primaryColor, secondaryColor } = project.restaurant.menuTheme;
  const restaurantSwatch: [string, string] | undefined = primaryColor && secondaryColor ? [primaryColor, secondaryColor] : undefined;

  const restart = () => {
    clearCampaignWizardState(id);
    setState(createCampaignWizardState());
  };
  const finish = () => {
    clearCampaignWizardState(id);
    navigate(`/app/projects/${id}/campaigns`);
  };

  const canNext =
    step === 'details' ? detailsError(state) === null : step === 'format' ? state.wantImage || state.wantVideo : true;
  const next = () => {
    if (step === 'generate') create.mutate();
    else goTo(CAMPAIGN_WIZARD_STEPS[stepIndex + 1]);
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <Container className="flex max-w-[1100px] flex-1 flex-col gap-8 py-8">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('campaignWizard.title')}</p>
              <p className="truncate text-lg font-medium tracking-[-0.02em]">{project.restaurant.name}</p>
            </div>
            <Link to={`/app/projects/${id}/campaigns`} className={buttonClass('ghost', 'sm')}>
              <X className="size-4" />
              {t('wizard.exit')}
            </Link>
          </div>
          <Stepper
            steps={CAMPAIGN_WIZARD_STEPS}
            current={step}
            label={(s) => t(`campaignWizard.steps.${s}`)}
            title={t('campaignWizard.title')}
            onSelect={goTo}
            maxReachable={state.campaignId ? 'review' : step}
          />
        </div>

        <div className="flex-1">
          {step === 'details' && <CampaignDetailsStep state={state} onChange={update} />}
          {step === 'dishes' && (
            <CampaignDishesStep products={project.products} selected={state.productIds} onChange={(productIds) => update({ productIds })} />
          )}
          {step === 'style' && <StyleStep themeId={state.themeId} note={state.note} restaurantSwatch={restaurantSwatch} onChange={update} />}
          {step === 'format' && <CampaignFormatStep state={state} onChange={update} videoTraits={videoTraits} />}
          {step === 'generate' && <CampaignSummaryStep state={state} dishes={dishes} videoTraits={videoTraits} />}
          {step === 'review' && (
            <CampaignReviewStep
              projectId={id}
              campaign={campaign}
              state={state}
              videoTraits={videoTraits}
              canPublish={canPublishFeastMedia(project.feastAccess)}
              onChange={update}
              onChangeStyle={() => goTo('style')}
              onRestart={restart}
              onFinish={finish}
            />
          )}
        </div>
      </Container>

      {step !== 'review' && (
        <div className="sticky bottom-(--native-bottom) z-20 border-t border-line bg-white/95 backdrop-blur">
          <Container className="flex max-w-[1100px] flex-col gap-2 py-3">
            {create.error && <ErrorText>{errorText(create.error)}</ErrorText>}
            <div className="flex items-center gap-3">
              {stepIndex > 0 ? (
                <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => goTo(CAMPAIGN_WIZARD_STEPS[stepIndex - 1])}>
                  {t('wizard.back')}
                </Button>
              ) : (
                <span />
              )}
              <span className="ml-auto hidden font-mono text-xs text-ink-muted sm:inline">
                {t('wizard.stepOf', { current: stepIndex + 1, total: CAMPAIGN_WIZARD_STEPS.length })}
              </span>
              <Button
                size="lg"
                className="ml-auto sm:ml-0"
                disabled={!canNext}
                loading={create.isPending}
                icon={step === 'generate' ? <Sparkles className="size-4" /> : undefined}
                onClick={next}
              >
                {step === 'generate' ? t('campaignWizard.generate.cta') : t('wizard.next')}
                {step !== 'generate' && <ArrowRight className="size-4" />}
              </Button>
            </div>
          </Container>
        </div>
      )}
    </div>
  );
}
