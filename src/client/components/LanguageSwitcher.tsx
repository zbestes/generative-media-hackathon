import { LANGUAGES, useI18n } from '../i18n';
import { cn } from './ui';

export function LanguageSwitcher({ inverted = false }: { inverted?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={cn('flex rounded-lg p-0.5 text-xs font-bold', inverted ? 'bg-white/10' : 'bg-ink/5')}
    >
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={cn(
            'rounded-md px-2 py-1 uppercase transition-colors',
            lang === code
              ? 'bg-brand text-white'
              : inverted
                ? 'text-white/60 hover:text-white'
                : 'text-ink-muted hover:text-ink',
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
