import type { ApiErrorBody } from '../../shared/types';
import { withAbsoluteMedia } from '../native/media';
import { apiOrigin, isNativeApp } from '../native/platform';
import { captureSession, currentToken, dropRejectedSession, sessionHeaders, sessionReady } from '../native/session';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

/**
 * /api altındaki uç noktalar için küçük fetch sarmalayıcısı. Web'de cookie tabanlı oturum kullanır;
 * iOS uygulamasında sunucuya mutlak adresle gider ve oturumu Bearer token ile taşır (native/session.ts).
 */
export async function api<T>(path: string, { method = 'GET', body, signal }: RequestOptions = {}): Promise<T> {
  const isForm = body instanceof FormData;
  await sessionReady;
  const sentToken = currentToken();
  let res: Response;
  try {
    res = await fetch(`${apiOrigin}/api${path}`, {
      method,
      credentials: isNativeApp ? 'omit' : 'same-origin',
      headers: { ...sessionHeaders(), ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}) },
      body: isForm ? body : body !== undefined ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError('NETWORK', 'Network error', 0);
  }

  if (res.status === 204) {
    await captureSession(path, undefined, sentToken);
    return undefined as T;
  }

  const data = (await res.json().catch(() => null)) as (T & Partial<ApiErrorBody>) | null;
  if (!res.ok) {
    if (res.status === 401) await dropRejectedSession(sentToken);
    throw new ApiError(
      data?.error?.code ?? 'UNKNOWN',
      data?.error?.message ?? res.statusText,
      res.status,
      data?.error?.details,
    );
  }
  return withAbsoluteMedia(await captureSession(path, data, sentToken), apiOrigin) as T;
}
