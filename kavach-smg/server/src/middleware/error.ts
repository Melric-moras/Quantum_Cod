import { Prisma } from '@prisma/client';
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

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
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
    const fields = Array.from(
      new Set(
        err.issues
          .flatMap((issue) => {
            if (issue.code === 'unrecognized_keys' && 'keys' in issue && Array.isArray(issue.keys)) {
              return issue.keys as string[];
            }
            const joined = issue.path.join('.');
            return joined ? [joined] : [];
          })
          .filter(Boolean)
      )
    );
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

  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({
      error: {
        code: 'VALIDATION',
        message: 'Invalid JSON request body',
      },
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2025') {
      res.status(404).json({
        error: {
          code: 'NOT_FOUND',
          message: 'Requested record not found',
        },
      });
      return;
    }
    if (err.code === 'P2002') {
      const target = Array.isArray(err.meta?.target) ? (err.meta.target as string[]) : undefined;
      res.status(409).json({
        error: {
          code: 'CONFLICT',
          message: 'A record with that unique value already exists',
          ...(target?.length ? { fields: target } : {}),
        },
      });
      return;
    }
    if (err.code === 'P2003') {
      res.status(400).json({
        error: {
          code: 'VALIDATION',
          message: 'Referenced record does not exist',
        },
      });
      return;
    }
  }

  const isAnonymousTipPost =
    req.method === 'POST' && req.originalUrl.split('?')[0].replace(/\/+$/, '') === '/api/tips';
  if (!isAnonymousTipPost) {
    console.error('Unhandled error:', (err as Error)?.message ?? 'unknown');
  }
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    },
  });
};
