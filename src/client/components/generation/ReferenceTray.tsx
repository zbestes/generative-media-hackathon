import { ChefHat, Film, Music, X } from 'lucide-react';
import type { LibraryItem } from '../../lib/library';
import { useI18n } from '../../i18n';
import { cn } from '../ui';

interface ReferenceTrayProps {
  items: LibraryItem[];
  onRemove: (index: number) => void;
  /** Panelden bir öğe sürükleniyor (drop alanını vurgula) */
  highlight: boolean;
  /** İmleç alanın üzerinde */
  isOver: boolean;
  emptyHint: string;
  /** Gelişmiş modda numara rozetleri prompt'taki @N işaretleriyle eşleşir */
  showTokens?: boolean;
}

export function ReferenceTray({ items, onRemove, highlight, isOver, emptyHint, showTokens = false }: ReferenceTrayProps) {
  const { t } = useI18n();

  return (
    <div
      className={cn(
        'rounded-xl border-2 border-dashed p-2.5 transition-colors',
        isOver ? 'border-brand bg-brand-soft' : highlight ? 'border-brand/50 bg-brand-soft/40' : 'border-ink/12 bg-surface/60',
      )}
    >
      {items.length === 0 ? (
        <p className={cn('px-2 py-3 text-center text-xs', highlight ? 'font-semibold text-brand' : 'text-ink-muted')}>
          {highlight ? t('generation.dropHere') : emptyHint}
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={item.key} className="group relative w-16" title={item.label}>
              <div className="relative size-16 overflow-hidden rounded-lg bg-white ring-1 ring-ink/10">
                <ReferenceThumb item={item} />
                <span className="absolute top-1 left-1 rounded-md bg-ink px-1.5 py-px font-mono text-[10px] font-bold text-white">
                  {showTokens ? `@${index + 1}` : index + 1}
                </span>
              </div>
              <button
                type="button"
                onClick={() => onRemove(index)}
                aria-label={`${t('generation.removeReference')}: ${item.label}`}
                className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-white text-ink shadow ring-1 ring-ink/10 transition hover:bg-brand hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
              >
                <X className="size-3" />
              </button>
              <p className="mt-1 truncate text-[10px] leading-tight text-ink-muted">{item.label}</p>
            </li>
          ))}
          {highlight && (
            <li className="grid size-16 place-items-center rounded-lg border-2 border-dashed border-brand/60 text-[10px] font-semibold text-brand">
              +
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function ReferenceThumb({ item }: { item: LibraryItem }) {
  if (!item.url || item.kind === null) {
    return (
      <div className="grid size-full place-items-center bg-surface text-ink/30">
        <ChefHat className="size-5" />
      </div>
    );
  }
  if (item.kind === 'audio') {
    return (
      <div className="grid size-full place-items-center bg-ink text-white">
        <Music className="size-5" />
      </div>
    );
  }
  if (item.kind === 'video') {
    return (
      <div className="relative size-full">
        <video src={item.url} muted preload="metadata" className="size-full object-cover" />
        <Film className="absolute right-1 bottom-1 size-3.5 text-white drop-shadow" />
      </div>
    );
  }
  return <img src={item.url} alt="" draggable={false} className="size-full object-cover" />;
}
