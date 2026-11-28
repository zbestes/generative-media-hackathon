import { foodPhotosFor } from '../lib/food';
import { cn } from './ui';

/** Karo zeminleri: açık kırmızı, nötr gri, açık lime. Fotoğraf bunların üstüne "kesilmiş" gibi oturur. */
const TINTS = ['#FFD9D4', '#EDEFF2', '#E9F8B7'];

/**
 * Kartların üstündeki üç karoluk yemek şeridi. Fotoğraflar beyaz zeminli olduğu için
 * renkli zeminle çarpılır (multiply) ve taşacak kadar büyütülür: düz stok karesi yerine kırpım.
 * Dekoratiftir; `seed` aynı kaldıkça aynı fotoğraflar çıkar.
 */
export function FoodStrip({ seed, className }: { seed: string; className?: string }) {
  return (
    <div aria-hidden className={cn('grid grid-cols-3 overflow-hidden', className)}>
      {foodPhotosFor(seed, TINTS.length).map((url, index) => (
        <span key={url} className="overflow-hidden" style={{ background: TINTS[index] }}>
          <img src={url} alt="" loading="lazy" className="size-full scale-150 object-cover mix-blend-multiply" />
        </span>
      ))}
    </div>
  );
}
