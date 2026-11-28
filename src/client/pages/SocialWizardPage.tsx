import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Camera,
  Clapperboard,
  Disc3,
  Film,
  Flame,
  Gem,
  House,
  Leaf,
  Megaphone,
  Minimize2,
  Palette,
  PartyPopper,
  Smartphone,
  Sparkles,
  Square,
  Store,
  Utensils,
  X,
  Zap,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import { SOCIAL_FORMATS, SOCIAL_GOALS, SOCIAL_OCCASIONS, SOCIAL_STYLES, type SocialFormat, type SocialGoal, type SocialStyle } from '../../shared/social';
import type { GenerationDTO } from '../../shared/types';
import { ChoiceStep, type ChoiceOption } from '../components/social/ChoiceStep';
import { DetailsStep } from '../components/social/DetailsStep';
import { ReferencesStep } from '../components/social/ReferencesStep';
import { ResultStep } from '../components/social/ResultStep';
import {
  SOCIAL_WIZARD_STEPS,
  canContinue,
  clearSocialWizardState,
  createSocialWizardState,
  isVideoFormat,
  loadSocialWizardState,
  saveSocialWizardState,
  socialBrief,
  type SocialVideoTraits,
  type SocialWizardState,
  type SocialWizardStep,
} from '../components/social/socialState';
import { useKindModels } from '../components/generation/ModelPicker';
import { QuickAction } from '../components/wizard/QuickAction';
import { Stepper } from '../components/wizard/Stepper';
import { Button, Container, ErrorText, Field, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useProject, useSocialGenerations } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

const FORMAT_ICONS = { instagram_post: Square, instagram_story: Smartphone, instagram_reels: Clapperboard, ad_video: Megaphone };
const GOAL_ICONS = { product_promo: Utensils, restaurant_promo: Store, new_product: Sparkles, brand_awareness: BadgeCheck, special_day: PartyPopper };
const STYLE_ICONS = {
  cinematic: Film,
  minimal: Minimize2,
  playful: Zap,
  premium: Gem,
  traditional: House,
  street: Flame,
  fresh: Leaf,
  retro: Disc3,
  pop: Palette,
  flash: Camera,
};

/**
 * Sosyal medya içerik sihirbazı: içerik türü → amaç → tarz → referanslar → kişiselleştirme → sonuç.
 * Kullanıcı prompt yazmaz; seçimler sunucuda hazır şablonlarla İngilizce prompt'a dönüşür ve
 * içerik türüne göre fal modeli otomatik seçilir.
 */
export function SocialWizardPage() {
  const { id = '' } = useParams();
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: project, isLoading, error } = useProject(id);
  const { data: generations = [] } = useSocialGenerations(id);
  const [state, setState] = useState<SocialWizardState>(() => loadSocialWizardState(id) ?? createSocialWizardState());
  // Varsayılan sosyal video modeli (reference-to-video) kapak görseline ihtiyaç duyar mı / ses verebilir mi.
  const { defaultModel: videoModel } = useKindModels('social_video', '');
  const videoTraits: SocialVideoTraits = {
    fromImage: videoModel?.capabilities.requiresImage ?? false,
    audio: videoModel?.producesAudio ?? true,
  };

  // Gövdeli yazım şart: yeni tarayıcılarda window.scrollTo bir Promise döndürür ve React onu temizleme fonksiyonu sanar.
  useEffect(() => {
    saveSocialWizardState(id, state);
  }, [id, state]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.step]);

  const update = (patch: Partial<SocialWizardState>) => setState((prev) => ({ ...prev, ...patch }));
  const goTo = (step: SocialWizardStep) => update({ step });

  // Video formatında kapak görseli (başlık + logo) ve video birlikte istenir: video, ürün/mekân fotoğraflarından
  // üretilir ve kapağı beklemez. Varsayılan yerine image-to-video bir model seçildiyse video, kapak hazır olunca
  // sonuç adımında ondan üretilir.
  const create = useMutation({
    mutationFn: async () => {
      const brief = socialBrief(state);
      const generate = async (output: 'image' | 'video' | 'keyframe') =>
        (await api<{ generation: GenerationDTO }>(`/projects/${id}/social/generate`, { method: 'POST', body: { brief, output } })).generation;
      // Animasyonda önce yazısız stil karesi: video, kare hazır olunca ondan üretilir (sonuç adımı başlatır).
      const animated = isVideoFormat(state) && !videoTraits.fromImage && state.animation !== 'real';
      const parallelVideo = isVideoFormat(state) && !videoTraits.fromImage && !animated;
      const [image, video, keyframe] = await Promise.all([
        generate('image'),
        parallelVideo ? generate('video') : Promise.resolve(null),
        animated ? generate('keyframe') : Promise.resolve(null),
      ]);
      return { image, video, keyframe };
    },
    onSuccess: async ({ image, video, keyframe }) => {
      update({
        step: 'result',
        imageGenerationId: image.id,
        videoGenerationId: video?.id ?? null,
        videoFromImageId: null,
        keyframeGenerationId: keyframe?.id ?? null,
        videoFromKeyframeId: null,
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.social(id) });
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
  const stepIndex = SOCIAL_WIZARD_STEPS.indexOf(step);
  const hasResult = Boolean(state.imageGenerationId || state.videoGenerationId);
  const homePath = `/app/projects/${id}`;

  const restart = () => {
    clearSocialWizardState(id);
    create.reset();
    setState(createSocialWizardState());
  };
  const finish = () => {
    clearSocialWizardState(id);
    navigate(homePath);
  };

  const formatOptions: ChoiceOption<SocialFormat>[] = SOCIAL_FORMATS.map((value) => ({
    value,
    icon: FORMAT_ICONS[value],
    title: t(`social.format.options.${value}.title`),
    body: t(`social.format.options.${value}.body`),
    tag: t(`social.format.options.${value}.tag`),
  }));
  const goalOptions: ChoiceOption<SocialGoal>[] = SOCIAL_GOALS.map((value) => ({
    value,
    icon: GOAL_ICONS[value],
    title: t(`social.goal.options.${value}.title`),
    body: t(`social.goal.options.${value}.body`),
  }));
  const styleOptions: ChoiceOption<SocialStyle>[] = SOCIAL_STYLES.map((value) => ({
    value,
    icon: STYLE_ICONS[value],
    title: t(`social.style.options.${value}.title`),
    body: t(`social.style.options.${value}.body`),
  }));

  const isGenerateStep = step === 'details';
  const next = () => {
    if (isGenerateStep) create.mutate();
    else goTo(SOCIAL_WIZARD_STEPS[stepIndex + 1]);
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <Container className="flex max-w-[1100px] flex-1 flex-col gap-8 py-8">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('social.title')}</p>
              <p className="truncate text-lg font-medium tracking-[-0.02em]">{project.restaurant.name}</p>
            </div>
            <Link to={homePath} className={buttonClass('ghost', 'sm')}>
              <X className="size-4" />
              {t('wizard.exit')}
            </Link>
          </div>
          <Stepper
            steps={SOCIAL_WIZARD_STEPS}
            current={step}
            label={(s) => t(`social.steps.${s}`)}
            title={t('social.title')}
            onSelect={goTo}
            maxReachable={hasResult ? 'result' : step}
          />
        </div>

        <div className="flex-1">
          {step === 'format' && (
            <ChoiceStep
              title={t('social.format.title')}
              body={t('social.format.body')}
              options={formatOptions}
              value={state.format}
              onChange={(format) => update({ format })}
            />
          )}
          {step === 'goal' && (
            <ChoiceStep
              title={t('social.goal.title')}
              body={t('social.goal.body')}
              options={goalOptions}
              value={state.goal}
              onChange={(goal) => update({ goal })}
              footer={
                state.goal === 'special_day' && (
                  <Field label={t('social.goal.occasion')} hint={state.occasion === 'other' ? t('social.goal.occasionOtherHint') : undefined} className="max-w-4xl">
                    <div role="radiogroup" aria-label={t('social.goal.occasion')} className="flex flex-wrap gap-2">
                      {SOCIAL_OCCASIONS.map((occasion) => (
                        <QuickAction key={occasion} active={state.occasion === occasion} onClick={() => update({ occasion })}>
                          {t(`social.goal.occasions.${occasion}`)}
                        </QuickAction>
                      ))}
                    </div>
                  </Field>
                )
              }
            />
          )}
          {step === 'style' && (
            <ChoiceStep
              title={t('social.style.title')}
              body={t('social.style.body')}
              options={styleOptions}
              value={state.style}
              onChange={(style) => update({ style })}
              columns={3}
            />
          )}
          {step === 'references' && (
            <ReferencesStep projectId={id} products={project.products} references={state.references} onChange={(references) => update({ references })} />
          )}
          {step === 'details' && <DetailsStep state={state} videoTraits={videoTraits} onChange={update} restaurantName={project.restaurant.name} />}
          {step === 'result' && (
            <ResultStep
              projectId={id}
              state={state}
              generations={generations}
              videoTraits={videoTraits}
              onChange={update}
              onRegenerate={() => create.mutate()}
              regenerating={create.isPending}
              regenerateError={create.error}
              onEdit={goTo}
              onRestart={restart}
              onFinish={finish}
            />
          )}
        </div>
      </Container>

      {step !== 'result' && (
        <div className="sticky bottom-(--native-bottom) z-20 border-t border-line bg-white/95 backdrop-blur">
          <Container className="flex max-w-[1100px] flex-col gap-2 py-3">
            {create.error && <ErrorText>{errorText(create.error)}</ErrorText>}
            <div className="flex items-center gap-3">
              {stepIndex > 0 ? (
                <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => goTo(SOCIAL_WIZARD_STEPS[stepIndex - 1])}>
                  {t('wizard.back')}
                </Button>
              ) : (
                <span />
              )}
              <span className="ml-auto hidden font-mono text-xs text-ink-muted sm:inline">
                {t('wizard.stepOf', { current: stepIndex + 1, total: SOCIAL_WIZARD_STEPS.length })}
              </span>
              <Button
                size="lg"
                className="ml-auto sm:ml-0"
                disabled={!canContinue(state)}
                loading={create.isPending}
                icon={isGenerateStep ? <Sparkles className="size-4" /> : undefined}
                onClick={next}
              >
                {isGenerateStep ? t('social.create') : step === 'references' && state.references.length === 0 ? t('social.skip') : t('wizard.next')}
                {!isGenerateStep && <ArrowRight className="size-4" />}
              </Button>
            </div>
          </Container>
        </div>
      )}
    </div>
  );
}
