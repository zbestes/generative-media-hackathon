import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Loader2, PackageOpen, Send, Sparkles, X } from 'lucide-react';
import { canPublishFeastMedia, canWriteFeastMenu } from '../../../shared/feast';
import type { ProjectDetailDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { api } from '../../lib/api';
import { queryClient, queryKeys } from '../../lib/queries';
import { pendingFeastChanges, usePublishQueue } from '../../lib/usePublishQueue';
import { useErrorText } from '../../lib/useErrorText';
import { GenerationForm } from '../generation/GenerationForm';
import { useKindModels } from '../generation/ModelPicker';
import { createGenerationState, toGenerationRequest } from '../generation/state';
import { Button, Card, EmptyState, ErrorText } from '../ui';
import { ProductCard } from './ProductCard';

export function ProductsTab({ project }: { project: ProjectDetailDTO }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState(() => createGenerationState({ aspectRatio: '1:1' }));
  const { allowedKeys, selected: model } = useKindModels('product_image', form.normal.modelKey);
  // Menü görseli yalnızca normal modda üretilir: tema, model, en-boy oranı, restoran görselleri ve logo.
  // Tek görsel alan modelde restoran görselleri ve logo modele ulaşamaz; gönderilmez.
  const request = toGenerationRequest(form, allowedKeys, {
    normalOptions: true,
    restaurantImages: Boolean(model?.capabilities.multiImage),
  });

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

  // feast'e gönderilmemiş değişiklikler: seçili ve hazır olup menüdekiyle aynı olmayan görseller.
  const canPublish = canPublishFeastMedia(project.feastAccess);
  const pendingChanges = useMemo(() => pendingFeastChanges(project.products), [project.products]);
  const publishQueue = usePublishQueue(project.id);
  const { result: publishResult, clearResult: clearPublishResult } = publishQueue;

  // Başarı bildirimi birkaç saniye sonra kendiliğinden kaybolur; hata bildirimi kullanıcı kapatana kadar kalır.
  useEffect(() => {
    if (!publishResult || publishResult.failed > 0) return;
    const timer = setTimeout(clearPublishResult, 4000);
    return () => clearTimeout(timer);
  }, [publishResult, clearPublishResult]);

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
                  loading={generate.isPending && generate.variables !== undefined}
                  onClick={generateSelected}
                >
                  {t('generation.generateSelected', { count: selectedCount })}
                </Button>
              )}
              <Button
                variant={selectedCount > 0 ? 'secondary' : 'primary'}
                icon={<Sparkles className="size-4" />}
                disabled={project.products.length === 0}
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
          targetLabel={t('project.tabProducts')}
          variant="menu"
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
                canGenerate
                canWriteFeast={canWriteFeastMenu(project.feastAccess)}
                canPublishMedia={canPublish}
                publishLocked={publishQueue.running}
                isSelected={selection.has(product.id)}
                onToggleSelect={() => toggle(product.id)}
              />
            ))}
          </div>

          {/* Aşağı kaydırınca da erişilebilen yüzen eylem çubukları: seçim ve feast'e gönderilmemiş değişiklikler */}
          <div className="pointer-events-none sticky bottom-[calc(1rem+var(--native-bottom))] z-20 flex flex-col items-center gap-2">
            {selectedCount > 0 && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-5 text-sm text-white shadow-2xl">
                <span className="font-semibold">{t('products.selectedCount', { count: selectedCount })}</span>
                <Button size="sm" className="rounded-full!" icon={<Sparkles className="size-3.5" />} loading={generate.isPending} onClick={generateSelected}>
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

            {canPublish && (pendingChanges.length > 0 || publishQueue.running) && (
              <div
                role="status"
                className="pointer-events-auto flex items-center gap-3 rounded-full bg-ink py-2 pr-2 pl-5 text-sm text-white shadow-2xl"
              >
                {publishQueue.progress ? (
                  <span className="flex items-center gap-2 py-1.5 pr-3 font-semibold">
                    <Loader2 className="size-4 animate-spin text-brand" />
                    {publishQueue.progress.waiting
                      ? t('products.publishRateLimitWait')
                      : t('products.publishingProgress', { done: publishQueue.progress.done, total: publishQueue.progress.total })}
                  </span>
                ) : (
                  <>
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="size-2 rounded-full bg-brand" />
                      <span className="font-semibold">{t('products.pendingChanges', { count: pendingChanges.length })}</span>
                      <span className="hidden text-white/60 sm:inline">{t('products.pendingChangesHint')}</span>
                    </span>
                    <Button size="sm" className="rounded-full!" icon={<Send className="size-3.5" />} onClick={() => void publishQueue.run(pendingChanges)}>
                      {t('products.publishAll')}
                    </Button>
                  </>
                )}
              </div>
            )}

            {/* Toplu gönderim sonucu */}
            {!publishQueue.running && publishQueue.result && publishQueue.result.failed === 0 && publishQueue.result.sent > 0 && (
              <div role="status" className="pointer-events-auto flex items-center gap-2 rounded-full bg-lime px-5 py-2.5 text-sm font-semibold text-ink shadow-2xl">
                <CheckCircle2 className="size-4" />
                {t('products.publishAllDone', { count: publishQueue.result.sent })}
              </div>
            )}
            {!publishQueue.running && publishQueue.result && publishQueue.result.failed > 0 && (
              <div role="alert" className="pointer-events-auto flex max-w-xl items-start gap-3 rounded-lg bg-white p-3 text-sm shadow-2xl ring-1 ring-ink/10">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-brand-text" />
                <span className="flex-1">
                  {t('products.publishAllFailed', { count: publishQueue.result.failed })}{' '}
                  <span className="text-ink-muted">{errorText(publishQueue.result.firstError)}</span>
                </span>
                <button
                  type="button"
                  onClick={publishQueue.clearResult}
                  aria-label={t('common.close')}
                  className="grid size-6 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-ink/5 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
