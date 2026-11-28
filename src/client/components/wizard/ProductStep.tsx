import { Check, PackageOpen } from 'lucide-react';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { formatPrice } from '../../lib/format';
import { Plate } from '../Plate';
import { EmptyState, cn } from '../ui';
import { StepHeading } from './StepHeading';
import { productPhoto } from './state';

interface ProductStepProps {
  products: ProductDTO[];
  selected: string[];
  onChange: (productIds: string[]) => void;
}

/** Adım 1: hangi yemekler için fotoğraf istendiği. */
export function ProductStep({ products, selected, onChange }: ProductStepProps) {
  const { t, locale } = useI18n();
  const selectedSet = new Set(selected);
  const missingPhoto = products.filter((p) => !productPhoto(p)).map((p) => p.id);

  const toggle = (id: string) =>
    onChange(selectedSet.has(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  if (products.length === 0) {
    return <EmptyState icon={<PackageOpen className="size-6" />} title={t('wizard.products.empty')} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={t('wizard.products.title')} body={t('wizard.products.body')} />

      <div className="flex flex-wrap items-center gap-2">
        {missingPhoto.length > 0 && (
          <QuickAction onClick={() => onChange(missingPhoto)}>{t('wizard.products.selectMissing')}</QuickAction>
        )}
        <QuickAction onClick={() => onChange(products.map((p) => p.id))}>{t('wizard.products.selectAll')}</QuickAction>
        {selected.length > 0 && <QuickAction onClick={() => onChange([])}>{t('wizard.products.clear')}</QuickAction>}
        <span className="ml-auto font-mono text-xs text-ink-muted">{t('wizard.products.selected', { count: selected.length })}</span>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {products.map((product) => {
          const active = selectedSet.has(product.id);
          const photo = productPhoto(product);
          return (
            <li key={product.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => toggle(product.id)}
                className={cn(
                  'relative flex h-full w-full flex-col items-center gap-3 rounded-lg p-4 text-center transition',
                  active ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface ring-1 ring-transparent hover:bg-sunken',
                )}
              >
                <Plate src={photo?.url} alt={product.name} className="size-24" />
                <span className="flex w-full flex-col gap-0.5">
                  <span className="line-clamp-2 font-medium leading-tight tracking-[-0.01em]">{product.name}</span>
                  <span className="truncate font-mono text-[11px] text-ink-muted">
                    {[product.category, formatPrice(product.price, product.currency, locale)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span
                  className={cn(
                    'rounded-sm px-1.5 py-0.5 font-mono text-[10px]',
                    photo ? 'bg-white text-ink-muted' : 'bg-ink text-white',
                  )}
                >
                  {photo ? t('wizard.products.hasPhoto') : t('wizard.products.noPhoto')}
                </span>
                {active && (
                  <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-brand text-ink">
                    <Check className="size-3.5" />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function QuickAction({ onClick, children }: { onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-sm bg-white px-3 py-1.5 text-sm font-medium ring-1 ring-ink/15 transition hover:bg-surface hover:ring-ink/30"
    >
      {children}
    </button>
  );
}
