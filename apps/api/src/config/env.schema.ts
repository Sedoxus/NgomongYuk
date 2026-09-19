import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * The single repo-root .env, resolved from the built file location rather than cwd.
 * Build output lands at apps/api/dist/src/config/env.schema.js, so the repo root
 * (NgomongYuk/) is five levels up: config -> src -> dist -> api -> apps -> root.
 */
export const ENV_FILE_PATH = resolve(__dirname, '..', '..', '..', '..', '..', '.env');

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().startsWith('postgresql://', 'must be a postgresql:// url'),
  DIRECT_URL: z.string().startsWith('postgresql://', 'must be a postgresql:// url'),
});

export type Env = z.infer<typeof envSchema>;
