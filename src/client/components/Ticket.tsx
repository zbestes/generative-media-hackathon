import type { ReactNode } from 'react';
import { cn } from './ui';

/**
 * Sipariş fişi: bir fal işinin (kuyruk, üretim, sonuç) tasarımdaki karşılığı.
 * Üst kenarı kesik çizgili beyaz kâğıt, içeriği mono.
 */
export function Ticket({ title, className, children }: { title: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={cn('flex flex-col gap-0.5 border-t-2 border-dashed border-ink/30 bg-white px-3.5 py-3 font-mono text-xs leading-relaxed text-ink', className)}>
      <p className="font-medium uppercase">{title}</p>
      {children}
    </div>
  );
}
