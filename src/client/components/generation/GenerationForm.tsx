import { SlidersHorizontal, Wand2 } from 'lucide-react';
import { ASPECT_RATIOS } from '../../../shared/schemas';
import { useI18n } from '../../i18n';
import { Checkbox, Field, Input, Select, Textarea, cn } from '../ui';
import type { GenerationFormState } from './state';
import { ThemePicker } from './ThemePicker';

interface GenerationFormProps {
  value: GenerationFormState;
  onChange: (value: GenerationFormState) => void;
  /** Gelişmiş modda prompt'a eklenebilecek değişkenler, ör. ["product", "description"] */
  promptVariables: string[];
  restaurantSwatch?: [string, string];
  showSourceToggle?: boolean;
}

export function GenerationForm({ value, onChange, promptVariables, restaurantSwatch, showSourceToggle = true }: GenerationFormProps) {
  const { t } = useI18n();
  const setNormal = (patch: Partial<GenerationFormState['normal']>) => onChange({ ...value, normal: { ...value.normal, ...patch } });
  const setAdvanced = (patch: Partial<GenerationFormState['advanced']>) =>
    onChange({ ...value, advanced: { ...value.advanced, ...patch } });

  return (
    <div className="flex flex-col gap-5">
      {/* Mod seçimi */}
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface p-1.5 ring-1 ring-ink/8">
        {(['normal', 'advanced'] as const).map((mode) => {
          const active = value.mode === mode;
          const Icon = mode === 'normal' ? Wand2 : SlidersHorizontal;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onChange({ ...value, mode })}
              aria-pressed={active}
              className={cn(
                'flex items-start gap-3 rounded-xl p-3 text-left transition',
                active ? 'bg-white shadow-sm ring-1 ring-ink/10' : 'hover:bg-white/60',
              )}
            >
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', active ? 'bg-brand text-white' : 'bg-ink/5 text-ink-muted')}>
                <Icon className="size-4" />
              </span>
              <span>
                <span className="block text-sm font-bold">{mode === 'normal' ? t('generation.modeNormal') : t('generation.modeAdvanced')}</span>
                <span className="block text-xs text-ink-muted">
                  {mode === 'normal' ? t('generation.modeNormalHint') : t('generation.modeAdvancedHint')}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {value.mode === 'normal' ? (
        <>
          <Field label={t('generation.theme')}>
            <ThemePicker
              value={value.normal.themeId}
              onChange={(themeId) => themeId && setNormal({ themeId })}
              restaurantSwatch={restaurantSwatch}
            />
          </Field>
          <Field label={t('generation.note')} optional={t('common.optional')}>
            <Input
              value={value.normal.note}
              maxLength={300}
              onChange={(e) => setNormal({ note: e.target.value })}
              placeholder={t('generation.notePlaceholder')}
            />
          </Field>
        </>
      ) : (
        <>
          <Field
            label={t('generation.prompt')}
            hint={
              <span className="flex flex-wrap items-center gap-1.5">
                {t('generation.promptVars')}
                {promptVariables.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setAdvanced({ prompt: `${value.advanced.prompt}{{${name}}}` })}
                    className="rounded-md bg-ink/5 px-1.5 py-0.5 font-mono text-[11px] text-ink hover:bg-brand-soft hover:text-brand"
                  >
                    {`{{${name}}}`}
                  </button>
                ))}
              </span>
            }
          >
            <Textarea
              value={value.advanced.prompt}
              maxLength={4000}
              rows={4}
              onChange={(e) => setAdvanced({ prompt: e.target.value })}
              placeholder={t('generation.promptPlaceholder')}
            />
          </Field>

          <Field label={t('generation.theme')} optional={t('common.optional')}>
            <ThemePicker
              value={value.advanced.themeId}
              onChange={(themeId) => setAdvanced({ themeId })}
              allowNone
              restaurantSwatch={restaurantSwatch}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label={t('generation.aspectRatio')}>
              <Select
                value={value.advanced.aspectRatio}
                onChange={(e) => setAdvanced({ aspectRatio: e.target.value as GenerationFormState['advanced']['aspectRatio'] })}
              >
                {ASPECT_RATIOS.map((ratio) => (
                  <option key={ratio} value={ratio}>
                    {ratio}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('generation.seed')}>
              <Input
                type="number"
                min={0}
                value={value.advanced.seed}
                onChange={(e) => setAdvanced({ seed: e.target.value })}
                placeholder={t('generation.seedPlaceholder')}
              />
            </Field>
            <Field label={t('generation.guidanceScale')}>
              <Input
                type="number"
                min={1}
                max={20}
                step={0.5}
                value={value.advanced.guidanceScale}
                onChange={(e) => setAdvanced({ guidanceScale: e.target.value })}
                placeholder={t('generation.auto')}
              />
            </Field>
            <Field label={t('generation.strength')} hint={t('generation.strengthHint')}>
              <Input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={value.advanced.strength}
                onChange={(e) => setAdvanced({ strength: e.target.value })}
                placeholder={t('generation.auto')}
              />
            </Field>
          </div>

          <Field label={t('generation.negativePrompt')} optional={t('common.optional')}>
            <Input value={value.advanced.negativePrompt} maxLength={1000} onChange={(e) => setAdvanced({ negativePrompt: e.target.value })} />
          </Field>

          {showSourceToggle && (
            <Checkbox
              label={t('generation.useSourceImage')}
              checked={value.advanced.useSourceImage}
              onChange={(e) => setAdvanced({ useSourceImage: e.target.checked })}
            />
          )}
        </>
      )}
    </div>
  );
}
