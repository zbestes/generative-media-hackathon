import type { tr } from './tr';

type DeepStringify<T> = { [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]> };

/** Tüm diller bu şekle uymak zorunda (kaynak: tr.ts). */
export type Dictionary = DeepStringify<typeof tr>;

type Paths<T, Prefix extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? `${Prefix}${K}` : Paths<T[K], `${Prefix}${K}.`>;
}[keyof T & string];

/** Geçerli çeviri anahtarları, ör. "nav.listings" */
export type TKey = Paths<typeof tr>;

export const LANGUAGES = ['tr', 'en'] as const;
export type Lang = (typeof LANGUAGES)[number];
