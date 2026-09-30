jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { Test } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PrismaModule } from '../prisma/prisma.module';
import { RedisModule } from '../redis/redis.module';
import { RedisService } from '../redis/redis.service';
import { RedisSessionRepository } from './repository/redis-session.repository';
import { SESSION_REPOSITORY } from './repository/session.repository';
import { SessionModule } from './session.module';
import { SessionService } from './session.service';

describe('SessionModule', () => {
  it('wires SessionService to the Redis-backed repository', async () => {
    const redisService = {
      getClient: jest.fn().mockReturnValue({ get: jest.fn(), set: jest.fn() }),
    };
    const prismaService = {
      order: { findUnique: jest.fn() },
    };

    const module = await Test.createTestingModule({
      imports: [PrismaModule, RedisModule, SessionModule],
    })
      .overrideProvider(RedisService)
      .useValue(redisService)
      .overrideProvider(PrismaService)
      .useValue(prismaService)
      .compile();

    expect(module.get(SessionService)).toBeInstanceOf(SessionService);
    expect(module.get(SESSION_REPOSITORY)).toBeInstanceOf(RedisSessionRepository);
  });
});
