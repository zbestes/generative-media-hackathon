import type { ReactNode } from 'react';
import { cn } from '../ui';

/** Sihirbazlardaki küçük kısayol butonu (ör. "Tümünü seç", hazır kampanya fikirleri). */
export function QuickAction({ onClick, active = false, children }: { onClick: () => void; active?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'rounded-sm px-3 py-1.5 text-sm font-medium ring-1 transition',
        active ? 'bg-ink text-white ring-ink' : 'bg-white ring-ink/15 hover:bg-surface hover:ring-ink/30',
      )}
    >
      {children}
    </button>
  );
}
