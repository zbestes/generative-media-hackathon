import { useMemo, useState } from 'react';
import { Check, ChevronDown, Cpu, Star } from 'lucide-react';
import type { BrandingItem } from '../../../shared/branding';
import { BRANDING_DEFAULT_MODEL, brandingModelScore, type BrandingModelScore } from '../../../shared/branding-models';
import type { ModelOptionDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { useModels } from '../../lib/queries';
import { cn } from '../ui';

interface Props {
  item: BrandingItem;
  /** null = önerilen (ürünün testteki en iyi modeli) */
  value: string | null;
  onChange: (modelKey: string | null) => void;
}

/**
 * "Gelişmiş": marka tasarımının modeli. Testteki modeller ürün için verdiğimiz puana göre sıralanır ve
 * yıldızla gösterilir; testte olmayan düzenleme modelleri "test edilmedi" olarak altta listelenir.
 * Yalnızca görsel düzenleme (referans alan) modelleri listelenir; referans yoksa sunucu aynı modelin
 * metinden görsel ucuna düşer.
 */
export function BrandingModelPicker({ item, value, onChange }: Props) {
  const { t } = useI18n();
  const { data } = useModels();
  const recommended = BRANDING_DEFAULT_MODEL[item];
  const selectedKey = value ?? recommended;
  const [open, setOpen] = useState(value !== null);

  const models = useMemo(() => {
    const editModels = (data ?? []).filter((model) => model.kinds.includes('brand_mockup') && model.capabilities.requiresImage);
    const scored = editModels
      .map((model) => ({ model, score: brandingModelScore(item, model.key) }))
      .sort((a, b) => (b.score?.score ?? -1) - (a.score?.score ?? -1) || Number(b.model.key === recommended) - Number(a.model.key === recommended));
    return scored;
  }, [data, item, recommended]);

  const selected = models.find(({ model }) => model.key === selectedKey);

  return (
    <section className="max-w-5xl rounded-lg bg-surface">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 p-4 text-left sm:px-5"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-white text-ink-muted">
          <Cpu className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">{t('branding.advanced.title')}</span>
          <span className="block truncate text-sm text-ink-muted">
            {selected ? t('branding.advanced.current', { model: selected.model.label }) : t('branding.advanced.body')}
          </span>
        </span>
        <ChevronDown className={cn('size-4 shrink-0 text-ink-muted transition', open && 'rotate-180')} />
      </button>

      {open && (
        <div className="flex flex-col gap-3 px-4 pb-4 sm:px-5 sm:pb-5">
          <p className="text-sm text-ink-muted">{t('branding.advanced.body')}</p>
          <div role="radiogroup" aria-label={t('branding.advanced.title')} className="grid gap-2 md:grid-cols-2">
            {models.map(({ model, score }) => (
              <ModelCard
                key={model.key}
                model={model}
                score={score}
                recommended={model.key === recommended}
                active={model.key === selectedKey}
                // Önerilen seçilince null saklanır: ürün değişirse yeni ürünün önerileni kullanılır.
                onSelect={() => onChange(model.key === recommended ? null : model.key)}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function ModelCard({
  model,
  score,
  recommended,
  active,
  onSelect,
}: {
  model: ModelOptionDTO;
  score: BrandingModelScore | null;
  recommended: boolean;
  active: boolean;
  onSelect: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={cn(
        'relative flex flex-col gap-1.5 rounded-sm bg-white p-3 pr-10 text-left transition',
        active ? 'ring-2 ring-brand' : 'ring-1 ring-ink/10 hover:ring-ink/25',
      )}
    >
      <span className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{model.label}</span>
        {recommended && (
          <span className="rounded-sm bg-brand px-1.5 py-0.5 font-mono text-[10px] tracking-[0.06em] text-ink uppercase">
            {t('branding.advanced.recommended')}
          </span>
        )}
      </span>
      {score ? (
        <span className="flex items-center gap-2" title={score.estimated ? t('branding.advanced.estimatedHint') : undefined}>
          <Stars value={score.score} />
          <span className="font-mono text-xs text-ink-muted">
            {score.estimated ? '~' : ''}
            {score.score.toFixed(1)} / 5{score.estimated ? ` · ${t('branding.advanced.estimated')}` : ''}
          </span>
        </span>
      ) : (
        <span className="font-mono text-xs text-ink-muted">{t('branding.advanced.untested')}</span>
      )}
      <span className="text-sm text-ink-muted">{model.description}</span>
      {active && (
        <span className="absolute top-3 right-3 grid size-6 place-items-center rounded-full bg-brand text-ink">
          <Check className="size-3.5" />
        </span>
      )}
    </button>
  );
}

/** 5 yıldız; yarım puanlar yarım dolu yıldızla. */
function Stars({ value }: { value: number }) {
  const rounded = Math.round(value * 2) / 2;
  return (
    <span className="flex items-center gap-0.5" aria-label={`${value.toFixed(1)} / 5`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = rounded >= n ? 1 : rounded >= n - 0.5 ? 0.5 : 0;
        return (
          <span key={n} className="relative size-3.5">
            <Star className="absolute inset-0 size-3.5 text-ink/15" fill="currentColor" strokeWidth={0} />
            {fill > 0 && (
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Star className="size-3.5 text-brand" fill="currentColor" strokeWidth={0} />
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}
