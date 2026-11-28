import { cn } from './ui';

interface PlateProps {
  /** Yemeğin görseli; yoksa boş tabak çizilir. */
  src?: string | null;
  alt?: string;
  className?: string;
}

/**
 * Tasarım kuralı: bir yemek her zaman yuvarlak bir tabaktır (restoranlar kare karodur).
 * Boyutu `className` ile verilir (ör. `size-12`).
 */
export function Plate({ src, alt = '', className }: PlateProps) {
  if (src) {
    return <img src={src} alt={alt} loading="lazy" className={cn('shrink-0 rounded-full bg-sunken object-cover', className)} />;
  }
  return (
    <span role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt} className={cn('relative block shrink-0 rounded-full bg-white ring-1 ring-ink/10', className)}>
      <span className="absolute inset-[18%] rounded-full ring-1 ring-line" />
    </span>
  );
}
