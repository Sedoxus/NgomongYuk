import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from 'generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { ConfigService } from '@nestjs/config';
import { Env } from 'src/config/env.schema';

// Narrows the constructor generic so the `log` levels flow through to `$on`'s
// event-name union; without it that generic defaults to `never` under strict.
type PrismaServiceOptions = {
  adapter: PrismaPg;
  log: [
    { emit: 'event'; level: 'query' },
    { emit: 'event'; level: 'warn' },
    { emit: 'event'; level: 'error' },
  ];
};

@Injectable()
export class PrismaService
  extends PrismaClient<PrismaServiceOptions>
  implements OnModuleDestroy, OnModuleInit
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    // Pool bawaan pg membuang koneksi yang idle 10 detik. Kios yang sepi lalu
    // harus membuka ulang koneksi TLS ke database di giliran pertama (~0,7 detik).
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      idleTimeoutMillis: 5 * 60_000,
      keepAlive: true,
    });
    super({
      adapter,
      log: [
        { emit: 'event', level: 'query' },
        { emit: 'event', level: 'warn' },
        { emit: 'event', level: 'error' },
      ],
    });
  }

  async onModuleInit(): Promise<void> {
    this.$on('query', (event) => this.logger.debug(`${event.duration}ms ${event.query}`));
    this.$on('warn', (event) => this.logger.warn(event.message));
    this.$on('error', (event) => this.logger.error(event.message));

    // Fail the boot rather than continuing into a broken process.
    await this.$connect();
    this.logger.log('prisma connected');
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
