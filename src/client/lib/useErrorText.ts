import { useCallback } from 'react';
import { useI18n } from '../i18n';
import { ApiError } from './api';

/** API hata kodunu aktif dildeki mesaja çevirir (errors.<CODE>). */
export function useErrorText() {
  const { t, tryT } = useI18n();
  return useCallback(
    (err: unknown): string | null => {
      if (!err) return null;
      if (!(err instanceof ApiError)) return t('errors.UNKNOWN');
      const base = tryT(`errors.${err.code}`, err.message || t('errors.UNKNOWN'));
      const firstIssue = Array.isArray(err.details) ? (err.details[0] as { path?: string } | undefined) : undefined;
      return firstIssue?.path ? `${base} (${firstIssue.path})` : base;
    },
    [t, tryT],
  );
}
