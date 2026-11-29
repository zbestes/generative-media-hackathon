import { useState } from 'react';
import { Check, Images, Plus, Sparkles, Stamp, X } from 'lucide-react';
import { BRANDING_MAX_COLORS, BRANDING_NAME_MAX, BRANDING_SLOGAN_MAX, HEX_COLOR, type BrandingReferenceRole } from '../../../shared/branding';
import type { AssetDTO, ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { Field, Input, cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';
import { MAX_BRANDING_REFERENCES, feastLogoReference, type BrandingReferenceItem, type BrandingWizardState } from './brandingState';
import { LibraryPicker, type PickedReference } from './LibraryPicker';
import type { DroppedImage } from '../../lib/library';
import { UploadGroup } from './UploadGroup';

interface Props {
  project: ProjectDetailDTO;
  /** feast profilindeki logo (varsa) */
  feastLogoUrl: string | null;
  state: BrandingWizardState;
  onChange: (patch: Partial<BrandingWizardState>) => void;
}

const refKey = (ref: Pick<BrandingReferenceItem, 'type' | 'id'>) => `${ref.type}:${ref.id}`;

/** Adım 3: marka adı, renkler, slogan; mevcut logo, mevcut tasarımlar ve beğenilen referanslar. */
export function BrandStep({ project, feastLogoUrl, state, onChange }: Props) {
  const { t } = useI18n();
  const projectId = project.id;
  const [pickerRole, setPickerRole] = useState<BrandingReferenceRole | null>(null);
  const remaining = MAX_BRANDING_REFERENCES - state.references.length;
  const usesFeastLogo = state.references.some((ref) => ref.type === 'restaurant_logo');

  const add = (role: BrandingReferenceRole) => (assets: AssetDTO[]) =>
    onChange({
      references: [
        ...state.references,
        ...assets.map((asset) => ({ role, type: 'asset' as const, id: asset.id, url: asset.mediaUrl, name: asset.name })),
      ].slice(0, MAX_BRANDING_REFERENCES),
    });
  const addPicked = (role: BrandingReferenceRole) => (picked: PickedReference[]) =>
    onChange({
      references: [...state.references, ...picked.map((ref) => ({ role, ...ref }))].slice(0, MAX_BRANDING_REFERENCES),
    });
  const remove = (key: string) => onChange({ references: state.references.filter((ref) => refKey(ref) !== key) });
  // İçerik merkezinden bırakılan görsel, kütüphane penceresiyle aynı yoldan eklenir (aynı öğe iki kez eklenmez).
  const dropInto = (role: BrandingReferenceRole) => (image: DroppedImage) => {
    if (state.references.some((ref) => refKey(ref) === refKey(image))) return;
    addPicked(role)([{ type: image.type, id: image.id, url: image.url, name: image.name }]);
  };
  const itemsFor = (role: BrandingReferenceRole) =>
    state.references
      .filter((ref) => ref.role === role && ref.type !== 'restaurant_logo')
      .map((ref) => ({ key: refKey(ref), url: ref.url, name: ref.name }));

  const toggleFeastLogo = () => {
    if (!feastLogoUrl) return;
    if (usesFeastLogo) onChange({ references: state.references.filter((ref) => ref.type !== 'restaurant_logo') });
    else if (remaining > 0) onChange({ references: [feastLogoReference(feastLogoUrl), ...state.references] });
  };

  const setColor = (index: number, value: string) => onChange({ colors: state.colors.map((c, i) => (i === index ? value : c)) });

  return (
    <div className="flex flex-col gap-8">
      <StepHeading
        title={t('branding.brand.title')}
        body={t('branding.brand.body')}
        aside={
          <p className="font-mono text-xs text-ink-muted uppercase">
            {t('branding.brand.count', { count: state.references.length, max: MAX_BRANDING_REFERENCES })}
          </p>
        }
      />

      <div className="grid max-w-5xl gap-5 md:grid-cols-2">
        <Field label={t('branding.brand.name')} htmlFor="brand-name" hint={t('branding.brand.nameHint')}>
          <Input id="brand-name" value={state.brandName} maxLength={BRANDING_NAME_MAX} onChange={(e) => onChange({ brandName: e.target.value })} />
        </Field>
        <Field label={t('branding.brand.slogan')} optional={t('common.optional')} htmlFor="brand-slogan">
          <Input
            id="brand-slogan"
            value={state.slogan}
            maxLength={BRANDING_SLOGAN_MAX}
            onChange={(e) => onChange({ slogan: e.target.value })}
            placeholder={t('branding.brand.sloganPlaceholder')}
          />
        </Field>

        <Field label={t('branding.brand.colors')} hint={t('branding.brand.colorsHint')} className="md:col-span-2">
          <div className="flex flex-wrap items-center gap-3">
            {state.colors.map((color, index) => (
              <div key={index} className="flex items-center gap-2 rounded-sm bg-surface py-1.5 pr-1.5 pl-1.5">
                <label className="relative size-9 cursor-pointer overflow-hidden rounded-full ring-1 ring-ink/15" style={{ background: HEX_COLOR.test(color) ? color : '#ffffff' }}>
                  <input
                    type="color"
                    value={HEX_COLOR.test(color) ? color : '#ffffff'}
                    onChange={(e) => setColor(index, e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    aria-label={t('branding.brand.colorPick', { index: index + 1 })}
                  />
                </label>
                <span className="font-mono text-xs uppercase">{color}</span>
                <button
                  type="button"
                  onClick={() => onChange({ colors: state.colors.filter((_, i) => i !== index) })}
                  aria-label={t('branding.brand.colorRemove', { color })}
                  className="grid size-7 place-items-center rounded-full text-ink-muted hover:bg-ink/5 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            ))}
            {state.colors.length < BRANDING_MAX_COLORS && (
              <button
                type="button"
                onClick={() => onChange({ colors: [...state.colors, '#c8a165'] })}
                className="flex h-12 items-center gap-1.5 rounded-sm px-3 text-sm font-medium ring-1 ring-ink/15 hover:bg-surface"
              >
                <Plus className="size-4" />
                {t('branding.brand.colorAdd')}
              </button>
            )}
            {state.colors.length === 0 && <span className="text-sm text-ink-muted">{t('branding.brand.noColors')}</span>}
          </div>
        </Field>
      </div>

      <div className="grid max-w-5xl gap-3 md:grid-cols-2">
        <UploadGroup
          projectId={projectId}
          icon={Stamp}
          title={t('branding.brand.roles.logo.title')}
          body={t('branding.brand.roles.logo.body')}
          items={itemsFor('logo')}
          remaining={remaining}
          onUploaded={add('logo')}
          onRemove={remove}
          onOpenLibrary={() => setPickerRole('logo')}
          onDropImage={dropInto('logo')}
        >
          {feastLogoUrl && (
            <button
              type="button"
              aria-pressed={usesFeastLogo}
              onClick={toggleFeastLogo}
              className={cn(
                'flex items-center gap-3 rounded-sm p-2 text-left ring-1 transition',
                usesFeastLogo ? 'bg-white ring-2 ring-brand' : 'bg-white ring-ink/10 hover:ring-ink/25',
              )}
            >
              <img src={feastLogoUrl} alt="" className="size-14 shrink-0 object-contain" />
              <span className="min-w-0 flex-1 text-sm">
                <span className="block font-medium">{t('branding.brand.feastLogo')}</span>
                <span className="block text-ink-muted">{usesFeastLogo ? t('branding.brand.feastLogoOn') : t('branding.brand.feastLogoOff')}</span>
              </span>
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full', usesFeastLogo ? 'bg-brand text-ink' : 'ring-1 ring-ink/20')}>
                {usesFeastLogo && <Check className="size-3.5" />}
              </span>
            </button>
          )}
        </UploadGroup>
        <UploadGroup
          projectId={projectId}
          icon={Images}
          title={t('branding.brand.roles.brand_design.title')}
          body={t('branding.brand.roles.brand_design.body')}
          items={itemsFor('brand_design')}
          remaining={remaining}
          onUploaded={add('brand_design')}
          onRemove={remove}
          onOpenLibrary={() => setPickerRole('brand_design')}
          onDropImage={dropInto('brand_design')}
        />
        <UploadGroup
          projectId={projectId}
          icon={Sparkles}
          title={t('branding.brand.roles.inspiration.title')}
          body={t('branding.brand.roles.inspiration.body')}
          items={itemsFor('inspiration')}
          remaining={remaining}
          onUploaded={add('inspiration')}
          onRemove={remove}
          onOpenLibrary={() => setPickerRole('inspiration')}
          onDropImage={dropInto('inspiration')}
        />
      </div>

      {pickerRole && (
        <LibraryPicker
          project={project}
          title={t(`branding.brand.roles.${pickerRole}.title`)}
          existingKeys={new Set(state.references.map(refKey))}
          remaining={remaining}
          onAdd={addPicked(pickerRole)}
          onClose={() => setPickerRole(null)}
        />
      )}
    </div>
  );
}
