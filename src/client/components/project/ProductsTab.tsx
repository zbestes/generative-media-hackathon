import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PackageOpen, Sparkles, X } from 'lucide-react';
import { canPublishFeastMedia, canWriteFeastMenu } from '../../../shared/feast';
import type { ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { useErrorText } from '../../lib/useErrorText';
import { GenerationForm } from '../generation/GenerationForm';
import { useKindModels } from '../generation/ModelPicker';
import { createGenerationState, isGenerationStateValid, toGenerationRequest } from '../generation/state';
import { Button, Card, EmptyState, ErrorText } from '../ui';
import { ProductCard } from './ProductCard';

export function ProductsTab({ project, restaurantSwatch }: { project: ProjectDetailDTO; restaurantSwatch?: [string, string] }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState(() => createGenerationState({ aspectRatio: '1:1' }));
  const { allowedKeys } = useKindModels('product_image', form.advanced.modelKey);
  const request = toGenerationRequest(form, allowedKeys);
  const valid = isGenerationStateValid(form);

  // Seçili ürünler — feast senkronundan sonra artık olmayan ürünler seçimden düşer.
  const [selection, setSelection] = useState<Set<string>>(() => new Set());
  const selectedIds = useMemo(
    () => project.products.filter((p) => selection.has(p.id)).map((p) => p.id),
    [project.products, selection],
  );
  const selectedCount = selectedIds.length;
  const allSelected = selectedCount > 0 && selectedCount === project.products.length;

  const toggle = (productId: string) =>
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  const toggleAll = () => setSelection(allSelected ? new Set() : new Set(project.products.map((p) => p.id)));
  const clearSelection = () => setSelection(new Set());

  const generate = useMutation({
    mutationFn: (productIds?: string[]) =>
      api(`/projects/${project.id}/products/generate`, { method: 'POST', body: { request, productIds } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) }),
  });
  const generateSelected = () => generate.mutate(selectedIds, { onSuccess: clearSelection });

  // "Tümünü seç" kutusu kısmi seçimde ara durumda (indeterminate) görünür.
  const selectAllRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedCount > 0 && !allSelected;
  }, [allSelected, selectedCount]);

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold">{t('generation.settingsTitle')}</h2>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <div className="flex flex-wrap gap-2">
              {selectedCount > 0 && (
                <Button
                  icon={<Sparkles className="size-4" />}
                  disabled={!valid}
                  loading={generate.isPending && generate.variables !== undefined}
                  onClick={generateSelected}
                >
                  {t('generation.generateSelected', { count: selectedCount })}
                </Button>
              )}
              <Button
                variant={selectedCount > 0 ? 'secondary' : 'primary'}
                icon={<Sparkles className="size-4" />}
                disabled={!valid || project.products.length === 0}
                loading={generate.isPending && generate.variables === undefined}
                onClick={() => generate.mutate(undefined)}
              >
                {t('generation.generateAll')}
              </Button>
            </div>
            <span className="text-xs text-ink-muted">
              {selectedCount > 0 ? t('generation.generateSelectedHint') : t('generation.generateAllHint')}
            </span>
          </div>
        </div>
        <GenerationForm
          value={form}
          onChange={setForm}
          kind="product_image"
          promptVariables={['product', 'description', 'category', 'restaurant']}
          targetLabel={t('project.tabProducts')}
          restaurantSwatch={restaurantSwatch}
        />
        {generate.error && (
          <div className="mt-4">
            <ErrorText>{errorText(generate.error)}</ErrorText>
          </div>
        )}
      </Card>

      {project.products.length === 0 ? (
        <EmptyState icon={<PackageOpen className="size-5" />} title={t('products.empty')} />
      ) : (
        <div className="flex flex-col gap-3">
          {/* Seçim araç çubuğu */}
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex cursor-pointer items-center gap-2 font-semibold select-none">
              <input ref={selectAllRef} type="checkbox" className="size-4 accent-brand" checked={allSelected} onChange={toggleAll} />
              {t('products.selectAll')}
            </label>
            {selectedCount > 0 && (
              <>
                <span className="text-ink-muted">{t('products.selectedCount', { count: selectedCount })}</span>
                <button type="button" onClick={clearSelection} className="font-semibold text-brand hover:underline">
                  {t('products.clearSelection')}
                </button>
              </>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
            {project.products.map((product) => (
              <ProductCard
                key={product.id}
                projectId={project.id}
                product={product}
                request={request}
                canGenerate={valid}
                canWriteFeast={canWriteFeastMenu(project.feastAccess)}
                canPublishMedia={canPublishFeastMedia(project.feastAccess)}
                isSelected={selection.has(product.id)}
                onToggleSelect={() => toggle(product.id)}
              />
            ))}
          </div>

          {/* Aşağı kaydırınca da erişilebilen yüzen eylem çubuğu */}
          {selectedCount > 0 && (
            <div className="sticky bottom-4 z-20 mx-auto flex items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-5 text-sm text-white shadow-2xl">
              <span className="font-semibold">{t('products.selectedCount', { count: selectedCount })}</span>
              <Button size="sm" icon={<Sparkles className="size-3.5" />} disabled={!valid} loading={generate.isPending} onClick={generateSelected}>
                {t('generation.generate')}
              </Button>
              <button
                type="button"
                onClick={clearSelection}
                aria-label={t('products.clearSelection')}
                className="grid size-8 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
