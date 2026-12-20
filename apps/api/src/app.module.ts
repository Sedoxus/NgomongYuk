import { Module } from '@nestjs/common';
import { PrismaModule } from './prisma/prisma.module';
import { MenuModule } from './menu/menu.module';
import { ConfigModule } from '@nestjs/config';
import { ENV_FILE_PATH, envSchema } from './config/env.schema';
import { RedisModule } from './redis/redis.module';
import { SessionModule } from './session/session.module';
import { OrderModule } from './order/order.module';
import { AssistantModule } from './assistant/assistant.module';
import { KitchenModule } from './kitchen/kitchen.module';
import { HealthController } from './health/health.controller';
import { APP_PIPE } from '@nestjs/core';
import { ZodValidationPipe } from 'nestjs-zod';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [ENV_FILE_PATH],
      validate: (config) => envSchema.parse(config),
    }),
    PrismaModule,
    MenuModule,
    RedisModule,
    SessionModule,
    OrderModule,
    AssistantModule,
    KitchenModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_PIPE, useClass: ZodValidationPipe }],
})
export class AppModule {}
