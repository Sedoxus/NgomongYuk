import { Injectable } from '@nestjs/common';
import { RedisSessionContextSchema, type RedisSessionContext } from '@ngomongyuk/contracts';
import { PrismaService } from '../../prisma/prisma.service';
import { RedisService } from '../../redis/redis.service';
import type { SessionRecoveryOrder, SessionRepository } from './session.repository';

const sessionKey = (sessionId: string): string => `voice:session:${sessionId}`;

@Injectable()
export class RedisSessionRepository implements SessionRepository {
  constructor(
    private readonly redisService: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  async create(sessionId: string, context: RedisSessionContext, ttlSeconds: number): Promise<void> {
    await this.redisService
      .getClient()
      .set(sessionKey(sessionId), JSON.stringify(context), { EX: ttlSeconds });
  }

  async get(sessionId: string): Promise<RedisSessionContext | null> {
    const key = sessionKey(sessionId);
    const client = this.redisService.getClient();
    const value = await client.get(key);
    if (value === null) {
      return null;
    }

    let decoded: unknown;
    try {
      decoded = JSON.parse(value);
    } catch (error) {
      if (!(error instanceof SyntaxError)) {
        throw error;
      }

      await client.del(key);
      return null;
    }

    const parsedContext = RedisSessionContextSchema.safeParse(decoded);
    if (!parsedContext.success) {
      await client.del(key);
      return null;
    }

    return parsedContext.data;
  }

  async save(sessionId: string, context: RedisSessionContext, ttlSeconds: number): Promise<void> {
    await this.create(sessionId, context, ttlSeconds);
  }

  async findOrderBySessionId(sessionId: string): Promise<SessionRecoveryOrder | null> {
    const order = await this.prisma.order.findUnique({
      where: { sessionId },
      select: { id: true, status: true, version: true },
    });

    if (!order) {
      return null;
    }

    return {
      id: order.id,
      status: order.status,
      version: order.version,
    };
  }
}
