import type { ReactNode } from 'react';
import { cn } from './ui';

/**
 * Sonsuz kayan bant. İçerik iki kez basılır; ikinci kopya ekran okuyuculardan gizlenir.
 * Üzerine gelince durur, "hareketi azalt" tercihinde hiç kaymaz.
 */
export function Marquee({ children, slow = false, className }: { children: ReactNode; slow?: boolean; className?: string }) {
  const track = cn(
    'flex w-max shrink-0 group-hover:[animation-play-state:paused] motion-reduce:animate-none',
    slow ? 'animate-marquee-slow' : 'animate-marquee',
  );
  return (
    <div className={cn('group overflow-hidden', className)}>
      <div className={track}>
        <div className="flex shrink-0">{children}</div>
        <div className="flex shrink-0" aria-hidden>
          {children}
        </div>
      </div>
    </div>
  );
}
