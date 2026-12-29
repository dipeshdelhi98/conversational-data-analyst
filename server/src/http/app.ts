import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { type ErrorRequestHandler, type Express, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import { z } from 'zod';
import type { ApiError, ApiResponse, CatalogInfo, ChatAnswer } from '@cda/shared';
import type { Analyst } from '../analyst.js';
import { AppError } from '../errors.js';

const chatRequestSchema = z.object({
  question: z
    .string({ error: 'Please enter a question.' })
    .trim()
    .min(3, 'Please enter a question of at least 3 characters.')
    .max(300, 'Please keep the question under 300 characters.'),
});

export interface AppOptions {
  corsOrigins: string[];
  rateLimitPerMinute: number;
}

const requestIdOf = (res: Response): string => String(res.locals['requestId']);

function sendData<T>(res: Response, data: T): void {
  res.json({ success: true, data, requestId: requestIdOf(res) } satisfies ApiResponse<T>);
}

function sendError(res: Response, status: number, error: ApiError): void {
  res.status(status).json({ success: false, error, requestId: requestIdOf(res) } satisfies ApiResponse<never>);
}

export function createApp(analyst: Analyst, options: AppOptions): Express {
  const app = express();
  app.use((_req, res, next) => {
    res.locals['requestId'] = randomUUID();
    res.setHeader('X-Request-Id', requestIdOf(res));
    next();
  });
  app.use(helmet());
  app.use(cors({ origin: options.corsOrigins, methods: ['GET', 'POST'] }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => sendData(res, { status: 'ok' }));
  app.get('/api/catalog', (_req, res) => sendData<CatalogInfo>(res, analyst.describe()));

  const limiter = rateLimit({
    windowMs: 60_000,
    limit: options.rateLimitPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      sendError(res, 429, { code: 'RATE_LIMITED', message: 'Too many questions at once. Please wait a minute and try again.' }),
  });
  app.post('/api/chat', limiter, async (req, res) => {
    const parsed = chatRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      throw new AppError('VALIDATION_ERROR', 400, parsed.error.issues[0]?.message ?? 'Invalid request.');
    }
    sendData<ChatAnswer>(res, await analyst.ask(parsed.data.question));
  });

  app.use((_req, res) => sendError(res, 404, { code: 'NOT_FOUND', message: 'That endpoint does not exist.' }));
  app.use(handleError);
  return app;
}

const handleError: ErrorRequestHandler = (error: unknown, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    return sendError(res, error.status, {
      code: error.code,
      message: error.message,
      ...(error.suggestions ? { suggestions: error.suggestions } : {}),
    });
  }
  // body-parser errors carry a 4xx status: malformed JSON or an oversized body.
  const status = error instanceof Error && 'status' in error ? Number(error.status) : 500;
  if (status >= 400 && status < 500) {
    return sendError(res, status, { code: 'VALIDATION_ERROR', message: 'The request body is not valid.' });
  }
  // Details go to the log only; the request ID links the two.
  console.error(`[${requestIdOf(res)}]`, error);
  return sendError(res, 500, { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side. Please try again.' });
};
