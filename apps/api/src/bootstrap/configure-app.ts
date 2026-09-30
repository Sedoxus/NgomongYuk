import type { INestApplication } from '@nestjs/common';
import type { Env } from '../config/env.schema';

export function configureApp(app: INestApplication, env: Pick<Env, 'WEB_ORIGIN'>): void {
  app.setGlobalPrefix('api');
  app.enableCors({ origin: env.WEB_ORIGIN });
  app.enableShutdownHooks();
}
