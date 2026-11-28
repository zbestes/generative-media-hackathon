import { PackageOpen } from 'lucide-react';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { EmptyState, cn } from '../ui';
import { useDropZone } from '../library/useDropZone';
import { MAX_FEATURED_DISHES } from './campaignState';
import { DishTile } from './DishTile';
import { QuickAction } from './QuickAction';
import { StepHeading } from './StepHeading';

interface Props {
  products: ProductDTO[];
  selected: string[];
  onChange: (productIds: string[]) => void;
}

/** Kampanya sihirbazı adım 2 (isteğe bağlı): kampanyada öne çıkacak yemekler — fotoğrafları referans olur. */
export function CampaignDishesStep({ products, selected, onChange }: Props) {
  const { t } = useI18n();
  const selectedSet = new Set(selected);
  const full = selected.length >= MAX_FEATURED_DISHES;

  const toggle = (id: string) => {
    if (selectedSet.has(id)) onChange(selected.filter((x) => x !== id));
    else if (!full) onChange([...selected, id]);
  };

  // İçerik merkezinden bir menü ürünü bırakılırsa o yemek seçilir (yükleme ve üretimler bu adımda yok sayılır).
  const { isOver, handlers } = useDropZone({
    onItem: (item) => {
      const id = item.ref.id;
      if (item.ref.type !== 'product' || selectedSet.has(id) || full || !products.some((p) => p.id === id)) return;
      onChange([...selected, id]);
    },
  });

  return (
    <div {...handlers} className={cn('flex flex-col gap-6 rounded-lg transition', isOver && 'ring-2 ring-brand ring-offset-4')}>
      <StepHeading
        title={t('campaignWizard.dishes.title')}
        body={t('campaignWizard.dishes.body')}
        aside={<p className="font-mono text-xs text-ink-muted uppercase">{t('campaignWizard.dishes.skip')}</p>}
      />

      {products.length === 0 ? (
        <EmptyState icon={<PackageOpen className="size-6" />} title={t('wizard.products.empty')} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {selected.length > 0 && <QuickAction onClick={() => onChange([])}>{t('wizard.products.clear')}</QuickAction>}
            <span className="ml-auto font-mono text-xs text-ink-muted">
              {full
                ? t('campaignWizard.dishes.limit', { count: MAX_FEATURED_DISHES })
                : t('campaignWizard.dishes.selected', { count: selected.length, max: MAX_FEATURED_DISHES })}
            </span>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <li key={product.id}>
                <DishTile product={product} active={selectedSet.has(product.id)} disabled={full} onClick={() => toggle(product.id)} />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
