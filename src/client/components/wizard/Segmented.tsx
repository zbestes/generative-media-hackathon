import { cn } from '../ui';

/** Sihirbazlarda küçük, tek seçimli düğme grubu (ör. video süresi, bardak boyutu). */
export function Segmented<T extends string | number>(props: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {props.options.map(({ value, label }) => (
        <button
          key={value}
          type="button"
          aria-pressed={props.value === value}
          onClick={() => props.onChange(value)}
          className={cn(
            'rounded-sm px-4 py-2 text-sm ring-1 transition',
            props.mono && 'font-mono',
            props.value === value ? 'bg-ink text-white ring-ink' : 'bg-white ring-ink/15 hover:ring-ink/30',
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
