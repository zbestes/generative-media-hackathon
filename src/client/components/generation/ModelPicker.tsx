import { useMemo } from 'react';
import { AudioLines, Check, Clapperboard, Images, ImagePlus, Type, Volume2 } from 'lucide-react';
import type { GenerationKind, ModelOptionDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { useModels } from '../../lib/queries';
import { Badge, Spinner, cn } from '../ui';

/** Bir üretim türü için seçilebilir modeller, varsayılan ve seçili model. */
export function useKindModels(kind: GenerationKind, selectedKey: string) {
  const { data, isLoading } = useModels();
  return useMemo(() => {
    const models = (data ?? []).filter((model) => model.kinds.includes(kind));
    const defaultModel = models.find((model) => model.defaultFor.includes(kind)) ?? models[0];
    const selected = models.find((model) => model.key === selectedKey) ?? defaultModel;
    return { models, defaultModel, selected, allowedKeys: models.map((m) => m.key), isLoading };
  }, [data, isLoading, kind, selectedKey]);
}

interface ModelPickerProps {
  kind: GenerationKind;
  value: string;
  onChange: (key: string) => void;
}

export function ModelPicker({ kind, value, onChange }: ModelPickerProps) {
  const { t } = useI18n();
  const { models, defaultModel, selected, isLoading } = useKindModels(kind, value);

  if (isLoading) return <Spinner />;

  return (
    <div role="radiogroup" className="grid gap-2 sm:grid-cols-2">
      {models.map((model) => {
        const active = model.key === selected?.key;
        return (
          <button
            key={model.key}
            type="button"
            role="radio"
            aria-checked={active}
            // Varsayılan model seçilince '' saklanır; böylece varsayılan değişirse form da takip eder.
            onClick={() => onChange(model.key === defaultModel?.key ? '' : model.key)}
            className={cn(
              'relative flex flex-col items-start gap-1.5 rounded-xl p-3 text-left ring-1 transition',
              active ? 'bg-brand-soft ring-2 ring-brand' : 'bg-white ring-ink/10 hover:ring-ink/25',
            )}
          >
            <span className="flex w-full items-center gap-2 pr-6">
              <span className="text-sm font-bold">{model.label}</span>
              {model.key === defaultModel?.key && <Badge tone="ink">{t('generation.modelDefault')}</Badge>}
            </span>
            <span className="text-xs leading-snug text-ink-muted">{model.description}</span>
            <ModelBadges model={model} />
            <code className="font-mono text-[10px] text-ink/35">{model.endpointId}</code>
            {active && (
              <span className="absolute top-2.5 right-2.5 grid size-5 place-items-center rounded-full bg-brand text-white">
                <Check className="size-3" />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

function ModelBadges({ model }: { model: ModelOptionDTO }) {
  const { t } = useI18n();
  const c = model.capabilities;
  return (
    <span className="flex flex-wrap gap-1">
      {c.requiresImage && (
        <Badge>
          <ImagePlus className="size-3" />
          {t('generation.modelRequiresImage')}
        </Badge>
      )}
      {c.requiresVideo && (
        <Badge tone="warning">
          <Clapperboard className="size-3" />
          {t('generation.modelRequiresVideo')}
        </Badge>
      )}
      {c.requiresAudio && (
        <Badge tone="warning">
          <AudioLines className="size-3" />
          {t('generation.modelRequiresAudio')}
        </Badge>
      )}
      {!c.requiresImage && !c.requiresVideo && !c.requiresAudio && (
        <Badge>
          <Type className="size-3" />
          {t('generation.modelTextOnly')}
        </Badge>
      )}
      {c.multiImage && (
        <Badge>
          <Images className="size-3" />
          {t('generation.modelMultiImage')}
        </Badge>
      )}
      {c.nativeAudio && (
        <Badge>
          <Volume2 className="size-3" />
          {t('generation.modelAudio')}
        </Badge>
      )}
    </span>
  );
}
