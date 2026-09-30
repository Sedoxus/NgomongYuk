import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SESSION_REPOSITORY, type SessionRepository } from './repository/session.repository';
import type {
  AssistantPhase,
  CreateSessionResponse,
  OrderStatus,
  RedisSessionContext,
} from '@ngomongyuk/contracts';
import { randomUUID } from 'node:crypto';

const SESSION_TTL_SECONDS = 24 * 60 * 60;
const MAX_RECENT_TURNS = 20;
const ORDER_STATUS_TO_PHASE: Record<OrderStatus, AssistantPhase> = {
  draft: 'collecting',
  awaiting_confirmation: 'awaiting_confirmation',
  submitted: 'submitted',
  preparing: 'submitted',
  ready: 'submitted',
  completed: 'submitted',
  cancelled: 'cancelled',
  expired: 'cancelled',
};

@Injectable()
export class SessionService {
  constructor(
    @Inject(SESSION_REPOSITORY)
    private readonly repository: SessionRepository,
  ) {}

  async create(): Promise<CreateSessionResponse> {
    const sessionId = randomUUID();
    const context = createEmptyContext();

    await this.repository.create(sessionId, context, SESSION_TTL_SECONDS);
    return { sessionId, phase: 'collecting' };
  }

  async get(sessionId: string): Promise<RedisSessionContext | null> {
    const context = await this.repository.get(sessionId);
    if (context) {
      return context;
    }

    return this.recoverFromOrder(sessionId);
  }

  async patch(
    sessionId: string,
    changes: Partial<RedisSessionContext>,
  ): Promise<RedisSessionContext> {
    const currentContext = await this.get(sessionId);
    if (!currentContext) {
      throw new NotFoundException('Session not found');
    }

    const recentTurns = (changes.recent_turns ?? currentContext.recent_turns).slice(
      -MAX_RECENT_TURNS,
    );
    const updatedContext: RedisSessionContext = {
      ...currentContext,
      ...changes,
      recent_turns: recentTurns,
    };

    await this.repository.save(sessionId, updatedContext, SESSION_TTL_SECONDS);
    return updatedContext;
  }

  async recoverFromOrder(sessionId: string): Promise<RedisSessionContext | null> {
    const order = await this.repository.findOrderBySessionId(sessionId);
    if (!order) {
      return null;
    }

    const context: RedisSessionContext = {
      ...createEmptyContext(),
      order_id: order.id,
      phase: ORDER_STATUS_TO_PHASE[order.status],
      draft_version: order.version,
    };

    await this.repository.create(sessionId, context, SESSION_TTL_SECONDS);
    return context;
  }
}

function createEmptyContext(): RedisSessionContext {
  return {
    schema_version: 1,
    order_id: null,
    phase: 'collecting',
    last_recommendations: [],
    last_mentioned_item_id: null,
    pending_action: null,
    recent_turns: [],
    last_processed_request_id: null,
    draft_version: null,
  };
}
