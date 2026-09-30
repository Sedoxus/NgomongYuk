import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { RedisModule } from '../redis/redis.module';
import { RedisSessionRepository } from './repository/redis-session.repository';
import { SESSION_REPOSITORY } from './repository/session.repository';
import { SessionController } from './session.controller';
import { SessionService } from './session.service';

@Module({
  imports: [PrismaModule, RedisModule],
  controllers: [SessionController],
  providers: [
    SessionService,
    RedisSessionRepository,
    { provide: SESSION_REPOSITORY, useExisting: RedisSessionRepository },
  ],
  exports: [SessionService],
})
export class SessionModule {}
