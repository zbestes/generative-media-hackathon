import { LANGUAGES, useI18n } from '../i18n';
import { cn } from './ui';

export function LanguageSwitcher({ inverted = false }: { inverted?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div
      role="group"
      aria-label={t('common.language')}
      className={cn('flex items-center rounded-lg p-1 text-xs font-semibold', inverted ? 'h-11 bg-white ring-1 ring-ink/10' : 'bg-ink/5')}
    >
      {LANGUAGES.map((code) => (
        <button
          key={code}
          type="button"
          onClick={() => setLang(code)}
          aria-pressed={lang === code}
          className={cn(
            'rounded-md px-2 py-1 uppercase transition-colors',
            lang === code ? 'bg-ink text-white' : 'text-ink-muted hover:text-ink',
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
