import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * The single repo-root .env, resolved from the built file location rather than cwd.
 * Build output lands at apps/api/dist/src/config/env.schema.js, so the repo root
 * (NgomongYuk/) is five levels up: config -> src -> dist -> api -> apps -> root.
 */
export const ENV_FILE_PATH = resolve(__dirname, '..', '..', '..', '..', '..', '.env');

const postgresUrl = z.url().refine((value) => {
  const url = new URL(value);
  return ['postgres:', 'postgresql:'].includes(url.protocol) && Boolean(url.hostname);
}, 'must be a postgres:// or postgresql:// url with a host');

const redisUrl = z.url().refine((value) => {
  const url = new URL(value);
  return ['redis:', 'rediss:'].includes(url.protocol) && Boolean(url.hostname);
}, 'must be a redis:// or rediss:// url with a host');

const httpUrl = z.url().refine((value) => {
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname);
}, 'must be an http:// or https:// url with a host');

const webOrigin = httpUrl.refine((value) => {
  const url = new URL(value);
  return url.pathname === '/' && !url.search && !url.hash;
}, 'must be an origin without a path, query, or fragment');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl,
  REDIS_URL: redisUrl,
  NLU_URL: httpUrl.default('http://localhost:8002'),
  NLU_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(15_000),
  WEB_ORIGIN: webOrigin.default('http://localhost:3000'),
});

export type Env = z.infer<typeof envSchema>;
