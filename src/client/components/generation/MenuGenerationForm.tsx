import { useLayoutEffect, useRef } from 'react';
import { MousePointerClick } from 'lucide-react';
import { ASPECT_RATIOS, MAX_VENUE_IMAGES } from '../../../shared/schemas';
import type { GenerationKind } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { assetToItem, type LibraryItem } from '../../lib/library';
import { useLibrary, useLibraryTarget, type AddResult } from '../library/LibraryContext';
import { useDropZone } from '../library/useDropZone';
import { Badge, Field, Select } from '../ui';
import { ModelSelect, useKindModels } from './ModelPicker';
import { ReferenceTray } from './ReferenceTray';
import { isRestaurantImage, type GenerationFormState } from './state';
import { ThemePicker } from './ThemePicker';

interface MenuGenerationFormProps {
  value: GenerationFormState;
  onChange: (value: GenerationFormState) => void;
  kind: GenerationKind;
  /** İçerik panelinde "Ekleneceği yer" olarak gösterilen ad */
  targetLabel: string;
}

/**
 * Menü görseli ayarları: tema, model, en-boy oranı, restoran görselleri ve logo.
 * Gelişmiş mod, serbest prompt ve ek not yoktur. Restoran görselleri ve logo yalnızca birden çok görsel
 * alan modellerde gösterilir (diğerlerinde modele ulaşamazlar).
 */
export function MenuGenerationForm({ value, onChange, kind, targetLabel }: MenuGenerationFormProps) {
  const { t } = useI18n();
  const { selected } = useKindModels(kind, value.normal.modelKey);
  const can = selected?.capabilities;

  // Drop/tıkla-ekle olayları asenkron gelebilir; her zaman en güncel state üzerinde çalış.
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useLayoutEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });
  const update = (patch: Partial<GenerationFormState>) => {
    const next = { ...valueRef.current, ...patch };
    valueRef.current = next;
    onChangeRef.current(next);
  };
  const setNormal = (patch: Partial<GenerationFormState['normal']>) => update({ normal: { ...valueRef.current.normal, ...patch } });

  const addVenue = (item: LibraryItem): AddResult => {
    if (!isRestaurantImage(item)) return 'rejected';
    const venue = valueRef.current.venue;
    if (venue.some((v) => v.key === item.key)) return 'duplicate';
    if (venue.length >= MAX_VENUE_IMAGES) return 'limit';
    update({ venue: [...venue, item] });
    return 'added';
  };
  // Logo tek görseldir: yenisi eskisinin yerine geçer.
  const setLogo = (item: LibraryItem): AddResult => {
    if (!isRestaurantImage(item)) return 'rejected';
    if (valueRef.current.logo?.key === item.key) return 'duplicate';
    update({ logo: item });
    return 'added';
  };

  return (
    <div className="flex flex-col gap-5">
      <Field label={t('generation.theme')}>
        <ThemePicker value={value.normal.themeId} onChange={(themeId) => themeId && setNormal({ themeId })} />
      </Field>

      <div className="flex flex-wrap gap-4">
        <Field label={t('generation.model')}>
          <ModelSelect kind={kind} value={value.normal.modelKey} onChange={(modelKey) => setNormal({ modelKey })} />
        </Field>
        {can?.aspectRatio && (
          <Field label={t('generation.aspectRatio')}>
            <Select
              value={value.normal.aspectRatio}
              onChange={(e) => setNormal({ aspectRatio: e.target.value as GenerationFormState['normal']['aspectRatio'] })}
              className="w-28"
            >
              {ASPECT_RATIOS.map((ratio) => (
                <option key={ratio} value={ratio}>
                  {ratio}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>

      {can?.multiImage && (
        <div className="grid gap-5 lg:grid-cols-[2fr_1fr]">
          <ImageSlot
            label={t('generation.venueImages')}
            hint={t('generation.venueImagesHint')}
            emptyHint={t('generation.venueImagesEmpty')}
            targetLabel={`${targetLabel} · ${t('generation.venueImages')}`}
            items={value.venue}
            limit={MAX_VENUE_IMAGES}
            onAdd={addVenue}
            onRemove={(index) => update({ venue: valueRef.current.venue.filter((_, i) => i !== index) })}
          />
          <ImageSlot
            label={t('generation.logo')}
            hint={t('generation.logoHint')}
            emptyHint={t('generation.logoEmpty')}
            targetLabel={`${targetLabel} · ${t('generation.logo')}`}
            items={value.logo ? [value.logo] : []}
            limit={1}
            onAdd={setLogo}
            onRemove={() => update({ logo: null })}
          />
        </div>
      )}
    </div>
  );
}

interface ImageSlotProps {
  label: string;
  hint: string;
  emptyHint: string;
  targetLabel: string;
  items: LibraryItem[];
  limit: number;
  onAdd: (item: LibraryItem) => AddResult;
  onRemove: (index: number) => void;
}

/** Panelden sürüklenen, tıklanan veya masaüstünden bırakılan görselleri kabul eden isteğe bağlı alan. */
function ImageSlot({ label, hint, emptyHint, targetLabel, items, limit, onAdd, onRemove }: ImageSlotProps) {
  const { t } = useI18n();
  const { uploadFiles, reportAdd } = useLibrary();
  const target = useLibraryTarget(targetLabel, onAdd, limit);
  const drop = useDropZone({
    onItem: (item) => reportAdd(onAdd(item), item, limit),
    onFiles: async (files) => {
      const assets = await uploadFiles(files);
      assets.forEach((asset) => {
        const item = assetToItem(asset);
        reportAdd(onAdd(item), item, limit);
      });
    },
  });

  return (
    <div onPointerDownCapture={target.activate} onFocusCapture={target.activate}>
      <Field
        label={
          <span className="flex items-center gap-2">
            {label}
            <span className="font-normal text-ink/40">({t('common.optional')})</span>
            {target.isActive && (
              <Badge tone="brand" className="ml-auto">
                <MousePointerClick className="size-3" />
                {t('generation.activeEditor')}
              </Badge>
            )}
          </span>
        }
        hint={hint}
      >
        <div {...drop.handlers}>
          <ReferenceTray
            items={items}
            onRemove={onRemove}
            highlight={Boolean(target.dragging) && isRestaurantImage(target.dragging!)}
            isOver={drop.isOver}
            emptyHint={emptyHint}
          />
        </div>
      </Field>
    </div>
  );
}
