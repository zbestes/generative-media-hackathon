import { useEffect, useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Download, Info, PenLine, Palette, RefreshCw, RotateCcw, Shuffle } from 'lucide-react';
import type { GenerationDTO } from '../../../shared/types';
import { isGenerationPending } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { MediaPreview } from '../generation/MediaPreview';
import { Button, ErrorText, buttonClass, cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';
import { aspectClass, brandingBrief, brandingResult, type BrandingWizardState, type BrandingWizardStep } from './brandingState';

interface Props {
  projectId: string;
  state: BrandingWizardState;
  /** Projenin marka tasarımları (en yeniden eskiye) */
  generations: GenerationDTO[];
  onChange: (patch: Partial<BrandingWizardState>) => void;
  /** Aynı tercihlerle baştan üret */
  onRegenerate: () => void;
  regenerating: boolean;
  regenerateError: unknown;
  onEdit: (step: BrandingWizardStep) => void;
  onRestart: () => void;
  onFinish: () => void;
}

const HISTORY_SIZE = 12;

/**
 * Son adım: konsept ve/veya mockup önizlemesi, indirme, alternatif üretme.
 * "Her ikisi" seçildiyse konsept hazır olunca mockup o konseptten bir kez otomatik başlar;
 * konseptin alternatifi üretilirse mockup da yeni konsepte göre yenilenir.
 */
export function BrandingResultStep({
  projectId,
  state,
  generations,
  onChange,
  onRegenerate,
  regenerating,
  regenerateError,
  onEdit,
  onRestart,
  onFinish,
}: Props) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const { concept, mockup } = brandingResult(state, generations);
  const wantsConcept = state.output !== 'mockup';
  const wantsMockup = state.output !== 'concept';
  const chain = state.output === 'both';
  const ratio = aspectClass(state.item);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.branding(projectId) });

  const startMockup = useMutation({
    mutationFn: async (sourceGenerationId: string) =>
      (
        await api<{ generation: GenerationDTO }>(`/projects/${projectId}/branding/generate`, {
          method: 'POST',
          body: { brief: brandingBrief(state), stage: 'mockup', sourceGenerationId },
        })
      ).generation,
    onSuccess: (generation, sourceGenerationId) => {
      onChange({ mockupGenerationId: generation.id, mockupFromConceptId: sourceGenerationId });
      return refresh();
    },
  });

  // Aynı istem ve referanslarla yeni bir deneme (alternatif tasarım).
  const alternative = useMutation({
    mutationFn: async (gen: GenerationDTO) =>
      (await api<{ generation: GenerationDTO }>(`/generations/${gen.id}/regenerate`, { method: 'POST' })).generation,
    onSuccess: (generation) => {
      onChange(generation.kind === 'brand_concept' ? { conceptGenerationId: generation.id } : { mockupGenerationId: generation.id });
      return refresh();
    },
  });

  // Ref, StrictMode'daki çift effect'te ikinci isteği engeller.
  const started = useRef(new Set<string>());
  const { mutate: chainMockup } = startMockup;
  const conceptReadyId = concept?.status === 'completed' ? concept.id : null;
  useEffect(() => {
    if (!chain || !conceptReadyId) return;
    if (state.mockupFromConceptId === conceptReadyId || started.current.has(conceptReadyId)) return;
    started.current.add(conceptReadyId);
    chainMockup(conceptReadyId);
  }, [chain, conceptReadyId, state.mockupFromConceptId, chainMockup]);

  const current = [wantsConcept ? concept : null, wantsMockup ? mockup : null];
  const busy = current.some((gen) => gen && isGenerationPending(gen.status)) || regenerating || startMockup.isPending || alternative.isPending;
  const ready = (!wantsConcept || concept?.status === 'completed') && (!wantsMockup || mockup?.status === 'completed');
  const error = regenerateError ?? startMockup.error ?? alternative.error;
  const history = generations
    .filter((g) => g.status === 'completed' && g.id !== concept?.id && g.id !== mockup?.id)
    .slice(0, HISTORY_SIZE);

  return (
    <div className="flex flex-col gap-6">
      <StepHeading
        title={ready ? t('branding.result.readyTitle') : t('branding.result.pendingTitle')}
        body={ready ? t('branding.result.readyBody') : chain ? t('branding.result.pendingBothBody') : t('branding.result.pendingBody')}
        aside={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" icon={<Palette className="size-3.5" />} onClick={() => onEdit('style')}>
              {t('branding.result.changeStyle')}
            </Button>
            <Button variant="secondary" size="sm" icon={<PenLine className="size-3.5" />} onClick={() => onEdit('customize')}>
              {t('branding.result.changeDetails')}
            </Button>
          </div>
        }
      />

      <div className={cn('grid gap-4', wantsConcept && wantsMockup && 'md:grid-cols-2')}>
        {wantsConcept && (
          <ResultPanel
            title={t('branding.output.options.concept.title')}
            generation={concept}
            ratio={ratio}
            onAlternative={() => concept && alternative.mutate(concept)}
            disabled={busy}
          />
        )}
        {wantsMockup && (
          <ResultPanel
            title={t('branding.output.options.mockup.title')}
            generation={mockup}
            ratio={ratio}
            onAlternative={() => mockup && alternative.mutate(mockup)}
            disabled={busy}
            waitingLabel={chain && !mockup ? (concept?.status === 'failed' ? t('branding.result.conceptFailed') : t('branding.result.mockupAfterConcept')) : undefined}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" icon={<RefreshCw className="size-4" />} loading={regenerating} disabled={busy} onClick={onRegenerate}>
          {t('branding.result.regenerate')}
        </Button>
        {chain && <p className="text-xs text-ink-muted">{t('branding.result.chainHint')}</p>}
      </div>

      {error ? <ErrorText>{errorText(error)}</ErrorText> : null}

      <p className="flex max-w-3xl items-start gap-1.5 text-xs text-ink-muted">
        <Info className="mt-px size-3.5 shrink-0" />
        {t('branding.result.notPrintReady')}
      </p>

      {history.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{t('branding.result.history')}</h2>
          <ul className="flex gap-2 overflow-x-auto pb-1">
            {history.map((gen) => (
              <li key={gen.id} className="group relative size-24 shrink-0 overflow-hidden rounded-sm bg-surface ring-1 ring-ink/8">
                <img src={gen.mediaUrl ?? ''} alt="" loading="lazy" className="size-full object-cover" />
                <a
                  href={`/api/generations/${gen.id}/download`}
                  download
                  aria-label={t('wizard.review.download')}
                  className="absolute inset-0 grid place-items-center bg-ink/50 text-white opacity-0 transition group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Download className="size-5" />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="flex flex-col gap-3 rounded-lg bg-night p-4 text-white sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-night-muted">{t('branding.result.footerHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" className="text-night-muted hover:bg-white/10 hover:text-white" icon={<RotateCcw className="size-4" />} onClick={onRestart}>
            {t('branding.result.again')}
          </Button>
          <Button onClick={onFinish}>{t('campaignWizard.review.finish')}</Button>
        </div>
      </div>
    </div>
  );
}

/** Kare ve dikey sonuçlar ekranı kaplamasın diye genişlik orana göre sınırlanır. */
function ratioWidth(ratio: string): string {
  return ratio === 'aspect-video' ? 'max-w-[720px]' : 'max-w-[480px]';
}

function ResultPanel(props: {
  title: string;
  generation: GenerationDTO | null;
  ratio: string;
  onAlternative: () => void;
  disabled: boolean;
  /** Henüz üretim yokken gösterilecek açıklama (ör. "konsept hazır olunca başlar") */
  waitingLabel?: string;
}) {
  const { t } = useI18n();
  const { generation: gen } = props;
  return (
    <section className="flex flex-col gap-3 rounded-lg bg-surface p-3">
      <h2 className="font-mono text-xs tracking-[0.08em] text-ink-muted uppercase">{props.title}</h2>
      <MediaPreview
        generation={gen?.status === 'completed' ? gen : null}
        pending={gen && isGenerationPending(gen.status) ? gen : null}
        failed={gen?.status === 'failed' ? gen : null}
        emptyLabel={props.waitingLabel ?? t('wizard.review.waiting')}
        className={cn('mx-auto w-full bg-white', props.ratio, ratioWidth(props.ratio))}
      />
      {gen && !isGenerationPending(gen.status) && (
        <div className="flex flex-wrap justify-center gap-2">
          {gen.status === 'completed' && (
            <a href={`/api/generations/${gen.id}/download`} download className={buttonClass('primary', 'md')}>
              <Download className="size-4" />
              {t('wizard.review.download')}
            </a>
          )}
          <Button variant="secondary" icon={<Shuffle className="size-4" />} disabled={props.disabled} onClick={props.onAlternative}>
            {t('branding.result.alternative')}
          </Button>
        </div>
      )}
    </section>
  );
}
