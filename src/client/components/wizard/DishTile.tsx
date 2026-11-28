import { Check } from 'lucide-react';
import type { ProductDTO } from '../../../shared/types';
import { useI18n } from '../../i18n';
import { formatPrice } from '../../lib/format';
import { Plate } from '../Plate';
import { cn } from '../ui';
import { productPhoto } from './state';

interface DishTileProps {
  product: ProductDTO;
  active: boolean;
  onClick: () => void;
  /** Seçim sınırı doldu: seçili olmayanlar pasif görünür */
  disabled?: boolean;
}

/** Sihirbazlarda seçilebilir yemek kartı: yuvarlak tabak, ad, kategori · fiyat, fotoğraf durumu. */
export function DishTile({ product, active, onClick, disabled = false }: DishTileProps) {
  const { t, locale } = useI18n();
  const photo = productPhoto(product);

  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled && !active}
      onClick={onClick}
      className={cn(
        'relative flex h-full w-full flex-col items-center gap-3 rounded-lg p-4 text-center transition disabled:opacity-40',
        active ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface ring-1 ring-transparent hover:bg-sunken',
      )}
    >
      <Plate src={photo?.url} alt={product.name} className="size-24" />
      <span className="flex w-full flex-col gap-0.5">
        <span className="line-clamp-2 leading-tight font-medium tracking-[-0.01em]">{product.name}</span>
        <span className="truncate font-mono text-[11px] text-ink-muted">
          {[product.category, formatPrice(product.price, product.currency, locale)].filter(Boolean).join(' · ')}
        </span>
      </span>
      <span className={cn('rounded-sm px-1.5 py-0.5 font-mono text-[10px]', photo ? 'bg-white text-ink-muted' : 'bg-ink text-white')}>
        {photo ? t('wizard.products.hasPhoto') : t('wizard.products.noPhoto')}
      </span>
      {active && (
        <span className="absolute top-2 right-2 grid size-6 place-items-center rounded-full bg-brand text-ink">
          <Check className="size-3.5" />
        </span>
      )}
    </button>
  );
}
