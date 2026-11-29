import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Check } from 'lucide-react';
import { cn } from '../ui';
import { StepHeading } from '../wizard/StepHeading';

export interface ChoiceOption<T extends string> {
  value: T;
  icon: LucideIcon;
  title: string;
  body?: string;
  /** Kartın köşesindeki küçük etiket, ör. "4:5 görsel" */
  tag?: string;
}

interface Props<T extends string> {
  title: string;
  body: string;
  options: ChoiceOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  /** Çok seçenekli adımlarda (ör. marka sihirbazında 12 ürün) üç sütun */
  columns?: 2 | 3;
  /** Kartların altında gösterilecek ek alan (ör. "Diğer" için metin kutusu) */
  footer?: ReactNode;
}

/** Sihirbazların tek seçimli adımları (sosyal medya: içerik türü, amaç, tarz; marka: ürün, tarz, çıktı): büyük, tıklanabilir kartlar. */
export function ChoiceStep<T extends string>({ title, body, options, value, onChange, columns = 2, footer }: Props<T>) {
  return (
    <div className="flex flex-col gap-6">
      <StepHeading title={title} body={body} />
      <div role="radiogroup" aria-label={title} className={cn('grid gap-3 sm:grid-cols-2', columns === 3 ? 'max-w-5xl lg:grid-cols-3' : 'max-w-4xl')}>
        {options.map(({ value: option, icon: Icon, title: optionTitle, body: optionBody, tag }) => {
          const active = option === value;
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(option)}
              className={cn(
                'relative flex items-start gap-4 rounded-lg p-5 text-left transition',
                active ? 'bg-brand-soft ring-2 ring-brand' : 'bg-surface ring-1 ring-transparent hover:bg-sunken',
              )}
            >
              <span className={cn('grid size-11 shrink-0 place-items-center rounded-full', active ? 'bg-brand text-ink' : 'bg-white text-ink-muted')}>
                <Icon className="size-5" />
              </span>
              <span className="min-w-0 pr-6">
                <span className="block text-lg font-medium tracking-[-0.02em]">{optionTitle}</span>
                {optionBody && <span className="mt-0.5 block text-sm text-ink-muted">{optionBody}</span>}
                {tag && <span className="mt-2 block font-mono text-[11px] tracking-[0.06em] text-ink-muted uppercase">{tag}</span>}
              </span>
              {active && (
                <span className="absolute top-3 right-3 grid size-6 place-items-center rounded-full bg-brand text-ink">
                  <Check className="size-3.5" />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {footer}
    </div>
  );
}
