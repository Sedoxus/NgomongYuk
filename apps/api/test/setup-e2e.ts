import { config } from 'dotenv';
import { resolve } from 'node:path';

// Load the repo-root .env into process.env before AppModule validates it.
// This file lives at apps/api/test/, so the repo root is three levels up:
// test -> api -> apps -> root.
config({ path: resolve(__dirname, '..', '..', '..', '.env') });
