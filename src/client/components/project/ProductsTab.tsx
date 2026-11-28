import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { PackageOpen, Sparkles } from 'lucide-react';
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

  const generateAll = useMutation({
    mutationFn: () => api(`/projects/${project.id}/products/generate`, { method: 'POST', body: { request } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.project(project.id) }),
  });

  return (
    <div className="flex flex-col gap-6">
      <Card className="p-5 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold">{t('generation.settingsTitle')}</h2>
          <div className="flex flex-col items-start gap-1 sm:items-end">
            <Button
              icon={<Sparkles className="size-4" />}
              disabled={!valid || project.products.length === 0}
              loading={generateAll.isPending}
              onClick={() => generateAll.mutate()}
            >
              {t('generation.generateAll')}
            </Button>
            <span className="text-xs text-ink-muted">{t('generation.generateAllHint')}</span>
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
        {generateAll.error && (
          <div className="mt-4">
            <ErrorText>{errorText(generateAll.error)}</ErrorText>
          </div>
        )}
      </Card>

      {project.products.length === 0 ? (
        <EmptyState icon={<PackageOpen className="size-5" />} title={t('products.empty')} />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {project.products.map((product) => (
            <ProductCard key={product.id} projectId={project.id} product={product} request={request} canGenerate={valid} />
          ))}
        </div>
      )}
    </div>
  );
}
