import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { en } from './en';
import { tr } from './tr';
import { LANGUAGES, type Dictionary, type Lang, type TKey } from './types';

export type { Lang, TKey } from './types';
export { LANGUAGES } from './types';

const dictionaries: Record<Lang, Dictionary> = { tr, en };
const STORAGE_KEY = 'fl_lang';

type Vars = Record<string, string | number>;

interface I18nContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  /** Tip güvenli çeviri */
  t: (key: TKey, vars?: Vars) => string;
  /** Dinamik anahtarlar için (ör. API hata kodları); bulunamazsa fallback döner */
  tryT: (key: string, fallback: string, vars?: Vars) => string;
  locale: string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function lookup(dict: Dictionary, key: string): string | undefined {
  let node: unknown = dict;
  for (const part of key.split('.')) {
    if (node && typeof node === 'object' && part in node) node = (node as Record<string, unknown>)[part];
    else return undefined;
  }
  return typeof node === 'string' ? node : undefined;
}

function interpolate(text: string, vars?: Vars): string {
  if (!vars) return text;
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => (name in vars ? String(vars[name]) : match));
}

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && (LANGUAGES as readonly string[]).includes(stored)) return stored as Lang;
  } catch {
    // localStorage erişilemez olabilir (gizli pencere vb.)
  }
  return navigator.language?.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // yoksay
    }
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const dict = dictionaries[lang];
    return {
      lang,
      setLang,
      locale: lang === 'tr' ? 'tr-TR' : 'en-US',
      t: (key, vars) => interpolate(lookup(dict, key) ?? lookup(tr, key) ?? key, vars),
      tryT: (key, fallback, vars) => interpolate(lookup(dict, key) ?? fallback, vars),
    };
  }, [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside <I18nProvider>');
  return ctx;
}
