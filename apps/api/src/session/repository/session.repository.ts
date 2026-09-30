import type { OrderStatus, RedisSessionContext } from '@ngomongyuk/contracts';

export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface SessionRecoveryOrder {
  id: string;
  status: OrderStatus;
  version: number;
}

export interface SessionRepository {
  create(sessionId: string, context: RedisSessionContext, ttlSeconds: number): Promise<void>;
  get(sessionId: string): Promise<RedisSessionContext | null>;
  save(sessionId: string, context: RedisSessionContext, ttlSeconds: number): Promise<void>;
  findOrderBySessionId(sessionId: string): Promise<SessionRecoveryOrder | null>;
}
