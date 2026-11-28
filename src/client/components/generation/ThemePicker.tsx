import type { ReactNode } from 'react';
import { Ban, Check } from 'lucide-react';
import { THEMES, type ThemeId } from '../../../shared/themes';
import { useI18n } from '../../i18n';
import { cn } from '../ui';

interface ThemePickerProps {
  value: ThemeId | '';
  onChange: (value: ThemeId | '') => void;
  /** Gelişmiş modda "tema yok" seçeneği */
  allowNone?: boolean;
  /** Restoranın feast menü teması renkleri (restaurant teması için önizleme) */
  restaurantSwatch?: [string, string];
}

export function ThemePicker({ value, onChange, allowNone = false, restaurantSwatch }: ThemePickerProps) {
  const { t } = useI18n();

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
      {allowNone && (
        <ThemeTile selected={value === ''} onClick={() => onChange('')} name={t('generation.noTheme')} desc="—">
          <Ban className="size-4 text-ink/40" />
        </ThemeTile>
      )}
      {THEMES.map((theme) => {
        const swatch = theme.id === 'restaurant' && restaurantSwatch ? restaurantSwatch : theme.swatch;
        return (
          <ThemeTile
            key={theme.id}
            selected={value === theme.id}
            onClick={() => onChange(theme.id)}
            name={t(`themes.${theme.id}.name`)}
            desc={t(`themes.${theme.id}.desc`)}
          >
            <span className="flex -space-x-1.5">
              <span className="size-5 rounded-full ring-2 ring-white" style={{ background: swatch[0] }} />
              <span className="size-5 rounded-full ring-2 ring-white" style={{ background: swatch[1] }} />
            </span>
          </ThemeTile>
        );
      })}
    </div>
  );
}

function ThemeTile(props: { selected: boolean; onClick: () => void; name: string; desc: string; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      aria-pressed={props.selected}
      className={cn(
        'relative flex flex-col items-start gap-2 rounded-xl p-3 text-left ring-1 transition',
        props.selected ? 'bg-brand-soft ring-2 ring-brand' : 'bg-white ring-ink/10 hover:ring-ink/25',
      )}
    >
      {props.children}
      <span className="text-sm leading-tight font-semibold">{props.name}</span>
      <span className="text-xs leading-snug text-ink-muted">{props.desc}</span>
      {props.selected && (
        <span className="absolute top-2 right-2 grid size-5 place-items-center rounded-full bg-brand text-white">
          <Check className="size-3" />
        </span>
      )}
    </button>
  );
}
