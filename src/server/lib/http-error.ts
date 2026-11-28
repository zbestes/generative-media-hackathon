/**
 * API hataları `{ error: { code, message } }` formatında döner.
 * İstemci `code` alanını i18n sözlüğündeki `errors.<code>` anahtarına çevirir.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message?: string, details?: unknown) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const notFound = (resource = 'Resource') =>
  new HttpError(404, 'NOT_FOUND', `${resource} not found`);

export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err);
  } catch {
    return 'Unknown error';
  }
}
