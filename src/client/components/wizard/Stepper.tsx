import { Check } from 'lucide-react';
import { useI18n } from '../../i18n';
import { cn } from '../ui';

interface StepperProps<S extends string> {
  steps: readonly S[];
  current: S;
  /** Adım adı (ekranda görünen) */
  label: (step: S) => string;
  /** Erişilebilirlik için gezinme başlığı */
  title: string;
  /** Kullanıcının geri dönebileceği (tamamlanmış) adımlara tıklanabilir */
  onSelect: (step: S) => void;
  /** Bu adımdan sonrasına tıklanamaz (ör. üretim başlamadan inceleme) */
  maxReachable: S;
}

/** Sihirbazların ortak adım göstergesi: tamamlanan adımlar lime, aktif adım kırmızı. */
export function Stepper<S extends string>({ steps, current, label, title, onSelect, maxReachable }: StepperProps<S>) {
  const { t } = useI18n();
  const currentIndex = steps.indexOf(current);
  const maxIndex = steps.indexOf(maxReachable);

  return (
    <nav aria-label={title}>
      <p className="mb-3 font-mono text-xs text-ink-muted sm:hidden">
        {t('wizard.stepOf', { current: currentIndex + 1, total: steps.length })} · {label(current)}
      </p>
      <ol className="flex items-center gap-2">
        {steps.map((step, index) => {
          const done = index < currentIndex;
          const active = index === currentIndex;
          const reachable = index <= maxIndex && !active;
          return (
            <li key={step} className="flex min-w-0 flex-1 items-center gap-2">
              <button
                type="button"
                disabled={!reachable}
                onClick={() => onSelect(step)}
                aria-current={active ? 'step' : undefined}
                className={cn('flex min-w-0 items-center gap-2 text-left', reachable && 'hover:text-brand-text')}
              >
                <span
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-full font-mono text-xs font-semibold',
                    active && 'bg-brand text-ink',
                    done && 'bg-lime text-ink',
                    !active && !done && 'bg-white text-ink-muted ring-1 ring-ink/15',
                  )}
                >
                  {done ? <Check className="size-4" /> : index + 1}
                </span>
                <span className={cn('hidden truncate text-sm sm:block', active ? 'font-semibold text-ink' : 'text-ink-muted')}>
                  {label(step)}
                </span>
              </button>
              {index < steps.length - 1 && <span aria-hidden className={cn('h-px min-w-3 flex-1', done ? 'bg-ink/40' : 'bg-ink/10')} />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
