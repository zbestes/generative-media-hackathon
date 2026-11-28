import { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Camera,
  CupSoda,
  Disc3,
  Gem,
  IdCard,
  Landmark,
  Layers,
  Leaf,
  Minimize2,
  Package,
  Palette,
  PenTool,
  Plus,
  Sandwich,
  Shapes,
  Shirt,
  ShoppingBag,
  Signpost,
  Sparkles,
  Sticker,
  StickyNote,
  X,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  BRANDING_ITEMS,
  BRANDING_OTHER_MAX,
  BRANDING_OUTPUTS,
  BRANDING_STYLES,
  type BrandingItem,
  type BrandingOutput,
  type BrandingStyle,
} from '../../shared/branding';
import type { GenerationDTO, ProjectDetailDTO } from '../../shared/types';
import { BrandStep } from '../components/branding/BrandStep';
import { BrandingModelPicker } from '../components/branding/BrandingModelPicker';
import { BrandingResultStep } from '../components/branding/BrandingResultStep';
import { CustomizeStep } from '../components/branding/CustomizeStep';
import {
  BRANDING_WIZARD_STEPS,
  brandingBrief,
  canContinue,
  clearBrandingWizardState,
  createBrandingWizardState,
  loadBrandingWizardState,
  saveBrandingWizardState,
  selectItem,
  type BrandingWizardState,
  type BrandingWizardStep,
} from '../components/branding/brandingState';
import { ChoiceStep, type ChoiceOption } from '../components/social/ChoiceStep';
import { Stepper } from '../components/wizard/Stepper';
import { Button, Container, ErrorText, Field, Input, PageLoader, buttonClass } from '../components/ui';
import { useI18n } from '../i18n';
import { api } from '../lib/api';
import { queryClient, queryKeys, useBrandingGenerations, useProject } from '../lib/queries';
import { useErrorText } from '../lib/useErrorText';

const ITEM_ICONS = {
  logo: PenTool,
  cup: CupSoda,
  napkin: StickyNote,
  takeaway_box: Package,
  takeaway_bag: ShoppingBag,
  food_packaging: Sandwich,
  menu: BookOpen,
  business_card: IdCard,
  uniform: Shirt,
  signage: Signpost,
  sticker: Sticker,
  other: Plus,
};
const STYLE_ICONS = {
  minimal: Minimize2,
  premium: Gem,
  playful: Palette,
  traditional: Landmark,
  vintage: Disc3,
  natural: Leaf,
  existing: BadgeCheck,
};
const OUTPUT_ICONS = { concept: Shapes, mockup: Camera, both: Layers };

/**
 * Marka kimliği (Branding Studio) sihirbazı: ürün → tarz → marka bilgileri → kişiselleştirme → çıktı → sonuç.
 * Kullanıcı prompt yazmaz; seçimler sunucuda hazır şablonlarla İngilizce prompt'a dönüşür ve
 * çıktı türüne göre fal modeli otomatik seçilir (konsept: GPT Image, mockup: Nano Banana Pro).
 */
export function BrandingWizardPage() {
  const { id = '' } = useParams();
  const errorText = useErrorText();
  const { data: project, isLoading, error } = useProject(id);

  if (isLoading) return <PageLoader />;
  if (error || !project) {
    return (
      <Container className="py-12">
        <ErrorText>{errorText(error)}</ErrorText>
      </Container>
    );
  }
  // Durum, restoran profilindeki marka bilgileriyle başlar; bu yüzden proje yüklendikten sonra kurulur.
  return <BrandingWizard project={project} />;
}

function BrandingWizard({ project }: { project: ProjectDetailDTO }) {
  const id = project.id;
  const { t } = useI18n();
  const errorText = useErrorText();
  const navigate = useNavigate();
  const { data: generations = [] } = useBrandingGenerations(id);
  const [state, setState] = useState<BrandingWizardState>(() => loadBrandingWizardState(id, project) ?? createBrandingWizardState(project));

  // Gövdeli yazım şart: yeni tarayıcılarda window.scrollTo bir Promise döndürür ve React onu temizleme fonksiyonu sanar.
  useEffect(() => {
    saveBrandingWizardState(id, state);
  }, [id, state]);
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [state.step]);

  const update = (patch: Partial<BrandingWizardState>) => setState((prev) => ({ ...prev, ...patch }));
  const goTo = (step: BrandingWizardStep) => update({ step });

  // "Her ikisi"nde önce konsept istenir; mockup, konsept hazır olunca sonuç adımında ondan üretilir.
  const create = useMutation({
    mutationFn: async () => {
      const stage = state.output === 'mockup' ? 'mockup' : 'concept';
      const { generation } = await api<{ generation: GenerationDTO }>(`/projects/${id}/branding/generate`, {
        method: 'POST',
        body: { brief: brandingBrief(state), stage },
      });
      return generation;
    },
    onSuccess: async (generation) => {
      update(
        generation.kind === 'brand_mockup'
          ? { step: 'result', conceptGenerationId: null, mockupGenerationId: generation.id, mockupFromConceptId: null }
          : { step: 'result', conceptGenerationId: generation.id, mockupGenerationId: null, mockupFromConceptId: null },
      );
      await queryClient.invalidateQueries({ queryKey: queryKeys.branding(id) });
    },
  });

  const step = state.step;
  const stepIndex = BRANDING_WIZARD_STEPS.indexOf(step);
  const hasResult = Boolean(state.conceptGenerationId || state.mockupGenerationId);
  const homePath = `/app/projects/${id}`;

  const restart = () => {
    clearBrandingWizardState(id);
    create.reset();
    setState(createBrandingWizardState(project));
  };
  const finish = () => {
    clearBrandingWizardState(id);
    navigate(homePath);
  };

  const itemOptions: ChoiceOption<BrandingItem>[] = BRANDING_ITEMS.map((value) => ({
    value,
    icon: ITEM_ICONS[value],
    title: t(`branding.item.options.${value}.title`),
    body: t(`branding.item.options.${value}.body`),
  }));
  const styleOptions: ChoiceOption<BrandingStyle>[] = BRANDING_STYLES.map((value) => ({
    value,
    icon: STYLE_ICONS[value],
    title: t(`branding.style.options.${value}.title`),
    body: t(`branding.style.options.${value}.body`),
  }));
  const outputOptions: ChoiceOption<BrandingOutput>[] = BRANDING_OUTPUTS.map((value) => ({
    value,
    icon: OUTPUT_ICONS[value],
    title: t(`branding.output.options.${value}.title`),
    body: t(`branding.output.options.${value}.body`),
  }));

  const isGenerateStep = step === 'output';
  const next = () => {
    if (isGenerateStep) create.mutate();
    else goTo(BRANDING_WIZARD_STEPS[stepIndex + 1]);
  };

  return (
    <div className="flex min-h-[calc(100vh-4rem)] flex-col">
      <Container className="flex max-w-[1100px] flex-1 flex-col gap-8 py-8">
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('branding.title')}</p>
              <p className="truncate text-lg font-medium tracking-[-0.02em]">{project.restaurant.name}</p>
            </div>
            <Link to={homePath} className={buttonClass('ghost', 'sm')}>
              <X className="size-4" />
              {t('wizard.exit')}
            </Link>
          </div>
          <Stepper
            steps={BRANDING_WIZARD_STEPS}
            current={step}
            label={(s) => t(`branding.steps.${s}`)}
            title={t('branding.title')}
            onSelect={goTo}
            maxReachable={hasResult ? 'result' : step}
          />
        </div>

        <div className="flex-1">
          {step === 'item' && (
            <ChoiceStep
              title={t('branding.item.title')}
              body={t('branding.item.body')}
              options={itemOptions}
              value={state.item}
              onChange={(item) => update(selectItem(item))}
              columns={3}
              footer={
                state.item === 'other' && (
                  <Field label={t('branding.item.otherLabel')} htmlFor="brand-other" className="max-w-xl">
                    <Input
                      id="brand-other"
                      autoFocus
                      value={state.otherItem}
                      maxLength={BRANDING_OTHER_MAX}
                      onChange={(e) => update({ otherItem: e.target.value })}
                      placeholder={t('branding.item.otherPlaceholder')}
                    />
                  </Field>
                )
              }
            />
          )}
          {step === 'style' && (
            <ChoiceStep
              title={t('branding.style.title')}
              body={t('branding.style.body')}
              options={styleOptions}
              value={state.style}
              onChange={(style) => update({ style })}
              columns={3}
            />
          )}
          {step === 'brand' && <BrandStep project={project} feastLogoUrl={project.restaurant.logoUrl} state={state} onChange={update} />}
          {step === 'customize' && <CustomizeStep state={state} onChange={update} />}
          {step === 'output' && (
            <ChoiceStep
              title={t('branding.output.title')}
              body={t('branding.output.body')}
              options={outputOptions}
              value={state.output}
              onChange={(output) => update({ output })}
              columns={3}
              footer={state.item && <BrandingModelPicker item={state.item} value={state.modelKey} onChange={(modelKey) => update({ modelKey })} />}
            />
          )}
          {step === 'result' && (
            <BrandingResultStep
              projectId={id}
              state={state}
              generations={generations}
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
        <div className="sticky bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur">
          <Container className="flex max-w-[1100px] flex-col gap-2 py-3">
            {create.error && <ErrorText>{errorText(create.error)}</ErrorText>}
            <div className="flex items-center gap-3">
              {stepIndex > 0 ? (
                <Button variant="ghost" icon={<ArrowLeft className="size-4" />} onClick={() => goTo(BRANDING_WIZARD_STEPS[stepIndex - 1])}>
                  {t('wizard.back')}
                </Button>
              ) : (
                <span />
              )}
              <span className="ml-auto hidden font-mono text-xs text-ink-muted sm:inline">
                {t('wizard.stepOf', { current: stepIndex + 1, total: BRANDING_WIZARD_STEPS.length })}
              </span>
              <Button
                size="lg"
                className="ml-auto sm:ml-0"
                disabled={!canContinue(state)}
                loading={create.isPending}
                icon={isGenerateStep ? <Sparkles className="size-4" /> : undefined}
                onClick={next}
              >
                {isGenerateStep ? t('branding.create') : t('wizard.next')}
                {!isGenerateStep && <ArrowRight className="size-4" />}
              </Button>
            </div>
          </Container>
        </div>
      )}
    </div>
  );
}
