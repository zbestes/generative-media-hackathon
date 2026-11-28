import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import type { ApiErrorBody } from '../../shared/types';
import { HttpError } from '../lib/http-error';

const send = (res: Parameters<ErrorRequestHandler>[2], status: number, body: ApiErrorBody) =>
  res.status(status).json(body);

export const apiNotFound: RequestHandler = (req, res) => {
  send(res, 404, { error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.originalUrl}` } });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    return send(res, 400, {
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request',
        details: err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
      },
    });
  }
  if (err instanceof HttpError) {
    return send(res, err.status, { error: { code: err.code, message: err.message, details: err.details } });
  }
  if (err instanceof multer.MulterError) {
    return send(res, 400, { error: { code: 'UPLOAD_ERROR', message: err.message } });
  }
  // body-parser (bozuk JSON, çok büyük gövde) ve serve-static (olmayan dosya) http-errors fırlatır.
  const { status, expose } = (err ?? {}) as { status?: unknown; expose?: unknown };
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const code = status === 404 ? 'NOT_FOUND' : status === 413 ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST';
    // expose=false olan mesajlar (ör. ENOENT) sunucu dosya yollarını içerebilir — istemciye gönderme.
    const message = expose === true && err instanceof Error ? err.message : code;
    return send(res, status, { error: { code, message } });
  }

  console.error('[api] Unhandled error', err);
  return send(res, 500, { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } });
};
