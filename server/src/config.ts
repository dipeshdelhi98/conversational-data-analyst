import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65_535).default(4000),
  DATABASE_PATH: z.string().min(1).default('data/bank.db'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:5173'),
  RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(60),
  LLM_PROVIDER: z.enum(['mock', 'anthropic']).default('mock'),
  LLM_MODEL: z.string().min(1).default('claude-opus-5-6'),
});

export interface Config {
  port: number;
  databasePath: string;
  corsOrigins: string[];
  rateLimitPerMinute: number;
  llmProvider: 'mock' | 'anthropic';
  llmModel: string;
}

export function loadConfig(): Config {
  const envFile = resolve(REPO_ROOT, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  // "KEY=" in .env means "not set", so the default applies.
  const present = Object.fromEntries(Object.entries(process.env).filter(([, value]) => value !== ''));
  const parsed = envSchema.safeParse(present);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;
  return {
    port: env.PORT,
    databasePath: resolve(REPO_ROOT, env.DATABASE_PATH),
    corsOrigins: env.CORS_ORIGIN.split(',').map((origin) => origin.trim()),
    rateLimitPerMinute: env.RATE_LIMIT_PER_MINUTE,
    llmProvider: env.LLM_PROVIDER,
    llmModel: env.LLM_MODEL,
  };
}
