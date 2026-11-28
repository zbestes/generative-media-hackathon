import { useMemo } from 'react';
import { ChevronDown, Cpu } from 'lucide-react';
import type { GenerationKind } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { useModels } from '../../lib/queries';
import { cn } from '../ui';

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

interface ModelSelectProps {
  kind: GenerationKind;
  value: string;
  onChange: (key: string) => void;
  className?: string;
}

/** Prompt kutusunun köşesinde duran kompakt model seçici (yalnızca model adları). */
export function ModelSelect({ kind, value, onChange, className }: ModelSelectProps) {
  const { t } = useI18n();
  const { models, defaultModel, selected } = useKindModels(kind, value);
  if (models.length === 0) return null;

  // Konumlandırma (className) dış kapta; iç label her zaman relative kalır ki ikonlar hizalansın.
  return (
    <div className={cn('inline-flex', className)}>
    <label className="relative inline-flex items-center" title={selected?.description}>
      <Cpu className="pointer-events-none absolute left-2.5 size-3.5 text-brand" />
      <select
        aria-label={t('generation.model')}
        value={selected?.key ?? ''}
        // Varsayılan model seçilince '' saklanır; böylece varsayılan değişirse form da takip eder.
        onChange={(e) => onChange(e.target.value === defaultModel?.key ? '' : e.target.value)}
        className="h-8 max-w-[15rem] cursor-pointer appearance-none truncate rounded-lg bg-white pr-7 pl-7 text-xs font-semibold text-ink shadow-sm ring-1 ring-ink/15 outline-none hover:ring-ink/30 focus:ring-2 focus:ring-brand"
      >
        {models.map((model) => (
          <option key={model.key} value={model.key}>
            {model.label}
            {model.key === defaultModel?.key ? ` · ${t('generation.modelDefault')}` : ''}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 size-3.5 text-ink/50" />
    </label>
    </div>
  );
}
