import type { ErrorRequestHandler } from 'express';
import { MulterError } from 'multer';
import { ZodError } from 'zod';

export class HttpError extends Error {
  status: number;
  code: string;
  fields?: string[];

  constructor(status: number, code: string, message?: string, fields?: string[]) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.fields?.length ? { fields: err.fields } : {}),
      },
    });
    return;
  }
  if (err instanceof ZodError) {
    const fields = err.issues.map((issue) => issue.path.join('.')).filter(Boolean);
    res.status(400).json({
      error: {
        code: 'VALIDATION',
        message: err.issues[0]?.message ?? 'Validation failed',
        ...(fields.length ? { fields } : {}),
      },
    });
    return;
  }
  if (err instanceof MulterError) {
    res.status(400).json({
      error: {
        code: 'BAD_FILE',
        message: err.message,
      },
    });
    return;
  }
  console.error('Unhandled error:', (err as Error)?.message ?? 'unknown');
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
};
