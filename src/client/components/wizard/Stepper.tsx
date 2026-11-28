import { Check } from 'lucide-react';
import { useI18n } from '../../i18n';
import { cn } from '../ui';
import { WIZARD_STEPS, type WizardStep } from './state';

interface StepperProps {
  current: WizardStep;
  /** Kullanıcının geri dönebileceği (tamamlanmış) adımlara tıklanabilir */
  onSelect: (step: WizardStep) => void;
  /** Bu adımdan sonrasına tıklanamaz (ör. üretim başlamadan inceleme) */
  maxReachable: WizardStep;
}

export function Stepper({ current, onSelect, maxReachable }: StepperProps) {
  const { t } = useI18n();
  const currentIndex = WIZARD_STEPS.indexOf(current);
  const maxIndex = WIZARD_STEPS.indexOf(maxReachable);

  return (
    <nav aria-label={t('wizard.title')}>
      <p className="mb-3 font-mono text-xs text-ink-muted sm:hidden">
        {t('wizard.stepOf', { current: currentIndex + 1, total: WIZARD_STEPS.length })} · {t(`wizard.steps.${current}`)}
      </p>
      <ol className="flex items-center gap-2">
        {WIZARD_STEPS.map((step, index) => {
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
                  {t(`wizard.steps.${step}`)}
                </span>
              </button>
              {index < WIZARD_STEPS.length - 1 && (
                <span aria-hidden className={cn('h-px min-w-3 flex-1', done ? 'bg-ink/40' : 'bg-ink/10')} />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
