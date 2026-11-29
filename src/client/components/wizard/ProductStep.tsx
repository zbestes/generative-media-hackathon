import { PackageOpen } from 'lucide-react';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { EmptyState, cn } from '../ui';
import { useDropZone } from '../library/useDropZone';
import { DishTile } from './DishTile';
import { QuickAction } from './QuickAction';
import { StepHeading } from './StepHeading';
import { productPhoto } from './state';

interface ProductStepProps {
  products: ProductDTO[];
  selected: string[];
  onChange: (productIds: string[]) => void;
}

/** Menü sihirbazı adım 1: hangi yemekler için fotoğraf istendiği. */
export function ProductStep({ products, selected, onChange }: ProductStepProps) {
  const { t } = useI18n();
  const selectedSet = new Set(selected);
  const missingPhoto = products.filter((p) => !productPhoto(p)).map((p) => p.id);

  const toggle = (id: string) => onChange(selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  // İçerik merkezinden bir menü ürünü bırakılırsa o yemek seçilir (yükleme ve üretimler bu adımda yok sayılır).
  const { isOver, handlers } = useDropZone({
    onItem: (item) => {
      const id = item.ref.id;
      if (item.ref.type !== 'product' || selectedSet.has(id) || !products.some((p) => p.id === id)) return;
      onChange([...selected, id]);
    },
  });

  if (products.length === 0) {
    return <EmptyState icon={<PackageOpen className="size-6" />} title={t('wizard.products.empty')} />;
  }

  return (
    <div {...handlers} className={cn('flex flex-col gap-6 rounded-lg transition', isOver && 'ring-2 ring-brand ring-offset-4')}>
      <StepHeading title={t('wizard.products.title')} body={t('wizard.products.body')} />

      <div className="flex flex-wrap items-center gap-2">
        {missingPhoto.length > 0 && <QuickAction onClick={() => onChange(missingPhoto)}>{t('wizard.products.selectMissing')}</QuickAction>}
        <QuickAction onClick={() => onChange(products.map((p) => p.id))}>{t('wizard.products.selectAll')}</QuickAction>
        {selected.length > 0 && <QuickAction onClick={() => onChange([])}>{t('wizard.products.clear')}</QuickAction>}
        <span className="ml-auto font-mono text-xs text-ink-muted">{t('wizard.products.selected', { count: selected.length })}</span>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => (
          <li key={product.id}>
            <DishTile product={product} active={selectedSet.has(product.id)} onClick={() => toggle(product.id)} />
          </li>
        ))}
      </ul>
    </div>
  );
}
