import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { PrismaModule } from './prisma/prisma.module';
import { MenuModule } from './menu/menu.module';
import { ConfigModule } from '@nestjs/config';
import { ENV_FILE_PATH, envSchema } from './config/env.schema';
import { RedisModule } from './redis/redis.module';
import { SessionModule } from './session/session.module';
import { OrderModule } from './order/order.module';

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
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
