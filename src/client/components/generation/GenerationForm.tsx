import { useLayoutEffect, useRef, type DragEvent } from 'react';
import { AlertTriangle, MousePointerClick, SlidersHorizontal, Wand2 } from 'lucide-react';
import { ASPECT_RATIOS } from '../../../shared/schemas';
import type { GenerationKind } from '../../../shared/types';
import { ModelSelect, useKindModels } from './ModelPicker';
import { useI18n } from '../../i18n';
import { assetToItem, type LibraryItem } from '../../lib/library';
import { useLibrary, useLibraryTarget, type AddResult } from '../library/LibraryContext';
import { useDropZone } from '../library/useDropZone';
import { Badge, Checkbox, Field, Input, Select, Textarea, cn } from '../ui';
import { ReferenceTray } from './ReferenceTray';
import { addReference, removeReference, type GenerationFormState } from './state';
import { MenuGenerationForm } from './MenuGenerationForm';
import { ThemePicker } from './ThemePicker';

interface GenerationFormProps {
  value: GenerationFormState;
  onChange: (value: GenerationFormState) => void;
  /** Üretim türü — gelişmiş modda yalnızca bu türe uygun modeller listelenir */
  kind: GenerationKind;
  /** Gelişmiş modda prompt'a eklenebilecek değişkenler, ör. ["product", "description"] */
  promptVariables?: string[];
  /** İçerik panelinde "Ekleneceği yer" olarak gösterilen ad */
  targetLabel: string;
  showSourceToggle?: boolean;
  /**
   * full: normal + gelişmiş mod (kampanyalar). menu: tema, model, en-boy oranı, restoran görselleri ve logo
   * (menü görseli üretiminde gelişmiş mod, genel referanslar ve ek not yoktur).
   */
  variant?: 'full' | 'menu';
}

export function GenerationForm(props: GenerationFormProps) {
  // Ayrı bileşenler: menü formu kendi kütüphane hedeflerini (restoran görselleri, logo) kaydeder;
  // tam formun genel referans hedefi menüde kaydolup tıkla-ekle öğelerini görünmeyen alana çekmesin.
  return props.variant === 'menu' ? (
    <MenuGenerationForm value={props.value} onChange={props.onChange} kind={props.kind} targetLabel={props.targetLabel} />
  ) : (
    <FullGenerationForm {...props} />
  );
}

function FullGenerationForm({
  value,
  onChange,
  kind,
  promptVariables = [],
  targetLabel,
  showSourceToggle = true,
}: GenerationFormProps) {
  const { t } = useI18n();
  const { uploadFiles, reportAdd } = useLibrary();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const { selected: selectedModel } = useKindModels(kind, value.advanced.modelKey);
  const can = selectedModel?.capabilities;
  const hasParams = Boolean(can && (can.aspectRatio || can.seed || can.guidance || can.strength));

  // Seçili model zorunlu bir video/ses girdisi istiyorsa ve referanslarda yoksa uyar.
  const refKinds = new Set(value.references.map((ref) => ref.kind));
  const missingInput =
    can?.requiresVideo && !refKinds.has('video')
      ? t('errors.MODEL_NEEDS_VIDEO')
      : can?.requiresAudio && !refKinds.has('audio')
        ? t('errors.MODEL_NEEDS_AUDIO')
        : null;

  // Drop/tıkla-ekle olayları asenkron gelebilir; her zaman en güncel state üzerinde çalış.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  const commit = (next: GenerationFormState) => {
    valueRef.current = next;
    onChangeRef.current(next);
  };

  const add = (item: LibraryItem, insertAt?: number): AddResult => {
    const { state, result } = addReference(valueRef.current, item, insertAt);
    if (state !== valueRef.current) commit(state);
    return result;
  };

  const target = useLibraryTarget(targetLabel, (item) => add(item));
  const highlight = Boolean(target.dragging);

  const dropItem = (item: LibraryItem, insertAt?: number) => reportAdd(add(item, insertAt), item);
  const dropFiles = async (files: FileList, insertAt?: number) => {
    const assets = await uploadFiles(files);
    assets.forEach((asset, i) => dropItem(assetToItem(asset), i === 0 ? insertAt : undefined));
  };

  /** Prompt'a bırakılan öğe, metin alanı odaktaysa imlecin olduğu yere eklenir. */
  const caret = (_e: DragEvent) =>
    textareaRef.current && document.activeElement === textareaRef.current ? textareaRef.current.selectionStart : undefined;

  const trayDrop = useDropZone({ onItem: (item) => dropItem(item), onFiles: (files) => void dropFiles(files) });
  const promptDrop = useDropZone({
    onItem: (item, e) => dropItem(item, caret(e)),
    onFiles: (files, e) => void dropFiles(files, caret(e)),
  });

  const setNormal = (patch: Partial<GenerationFormState['normal']>) => onChange({ ...value, normal: { ...value.normal, ...patch } });
  const setAdvanced = (patch: Partial<GenerationFormState['advanced']>) =>
    onChange({ ...value, advanced: { ...value.advanced, ...patch } });

  const referencesLabel = (
    <span className="flex items-center gap-2">
      {t('generation.references')}
      <span className="font-normal text-ink/40">
        ({t('common.optional')})
      </span>
      {target.isActive && (
        <Badge tone="brand" className="ml-auto">
          <MousePointerClick className="size-3" />
          {t('generation.activeEditor')}
        </Badge>
      )}
    </span>
  );

  const tray = (
    <div {...trayDrop.handlers}>
      <ReferenceTray
        items={value.references}
        onRemove={(index) => onChange(removeReference(value, index))}
        highlight={highlight}
        isOver={trayDrop.isOver}
        emptyHint={t('generation.referencesHint')}
        showTokens={value.mode === 'advanced'}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-5" onPointerDownCapture={target.activate} onFocusCapture={target.activate}>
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
            <ThemePicker value={value.normal.themeId} onChange={(themeId) => themeId && setNormal({ themeId })} />
          </Field>
          <Field label={referencesLabel}>{tray}</Field>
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
            <div className="relative" {...promptDrop.handlers}>
              <Textarea
                ref={textareaRef}
                value={value.advanced.prompt}
                maxLength={4000}
                rows={5}
                onChange={(e) => setAdvanced({ prompt: e.target.value })}
                placeholder={t('generation.promptPlaceholder')}
                // Alt boşluk, sağ alt köşedeki model seçicinin metnin üstüne binmemesi için.
                className={cn('resize-none pb-12', highlight && 'ring-2 ring-brand/50', promptDrop.isOver && 'bg-brand-soft ring-brand')}
              />
              {highlight && (
                <span className="pointer-events-none absolute top-2 right-2 rounded-md bg-brand px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                  {t('generation.dropIntoPrompt')}
                </span>
              )}
              <ModelSelect
                kind={kind}
                value={value.advanced.modelKey}
                onChange={(modelKey) => setAdvanced({ modelKey })}
                className="absolute right-2 bottom-2"
              />
            </div>
            {missingInput && (
              <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700">
                <AlertTriangle className="size-3.5 shrink-0" />
                {missingInput}
              </p>
            )}
          </Field>

          <Field label={referencesLabel} hint={t('generation.referencesTokenHint')}>
            {tray}
          </Field>

          <Field label={t('generation.theme')} optional={t('common.optional')}>
            <ThemePicker
              value={value.advanced.themeId}
              onChange={(themeId) => setAdvanced({ themeId })}
              allowNone
            />
          </Field>

          {/* Yalnızca seçili modelin desteklediği parametreler gösterilir */}
          {hasParams && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {can?.aspectRatio && (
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
              )}
              {can?.seed && (
                <Field label={t('generation.seed')}>
                  <Input
                    type="number"
                    min={0}
                    value={value.advanced.seed}
                    onChange={(e) => setAdvanced({ seed: e.target.value })}
                    placeholder={t('generation.seedPlaceholder')}
                  />
                </Field>
              )}
              {can?.guidance && (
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
              )}
              {can?.strength && (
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
              )}
            </div>
          )}

          {can?.negativePrompt && (
            <Field label={t('generation.negativePrompt')} optional={t('common.optional')}>
              <Input value={value.advanced.negativePrompt} maxLength={1000} onChange={(e) => setAdvanced({ negativePrompt: e.target.value })} />
            </Field>
          )}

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
