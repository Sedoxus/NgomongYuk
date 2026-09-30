import { SessionService } from './session.service';
import {
  CreateSessionResponseSchema,
  RedisSessionContextSchema,
  type OrderStatus,
  type RedisSessionContext,
} from '@ngomongyuk/contracts';

const TTL_SECONDS = 24 * 60 * 60;

const EMPTY_CONTEXT: RedisSessionContext = {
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

describe('SessionService', () => {
  const repository = {
    create: jest
      .fn<Promise<void>, [string, RedisSessionContext, number]>()
      .mockResolvedValue(undefined),
    get: jest.fn<Promise<RedisSessionContext | null>, [string]>(),
    save: jest
      .fn<Promise<void>, [string, RedisSessionContext, number]>()
      .mockResolvedValue(undefined),
    findOrderBySessionId: jest.fn<
      Promise<{ id: string; status: OrderStatus; version: number } | null>,
      [string]
    >(),
  };

  let service: SessionService;

  beforeEach(() => {
    jest.clearAllMocks();
    repository.get.mockResolvedValue(null);
    repository.findOrderBySessionId.mockResolvedValue(null);
    service = new SessionService(repository);
  });

  it('creates a collecting session with an empty version-1 context and 24-hour TTL', async () => {
    const response = CreateSessionResponseSchema.parse(await service.create());
    expect(response.phase).toBe('collecting');
    expect(repository.create).toHaveBeenCalledTimes(1);
    const [savedSessionId, savedContext, ttlSeconds] = repository.create.mock.calls[0];
    expect(savedSessionId).toBe(response.sessionId);
    expect(ttlSeconds).toBe(TTL_SECONDS);
    expect(RedisSessionContextSchema.parse(savedContext)).toEqual(EMPTY_CONTEXT);
  });

  it('preserves untouched fields when patching the session context', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';

    const existingContext: RedisSessionContext = {
      ...EMPTY_CONTEXT,
      order_id: '22222222-2222-4222-8222-222222222222',
      last_mentioned_item_id: '33333333-3333-4333-8333-333333333333',
      recent_turns: [{ speaker: 'customer', text: 'Mau dua Ayam Crispy' }],
      draft_version: 2,
    };

    repository.get.mockResolvedValue(existingContext);

    const expectedContext: RedisSessionContext = {
      ...existingContext,
      phase: 'awaiting_confirmation',
    };

    const updatedContext = await service.patch(sessionId, {
      phase: 'awaiting_confirmation',
    });

    expect(repository.get).toHaveBeenCalledWith(sessionId);
    expect(updatedContext).toEqual(expectedContext);
    expect(repository.save).toHaveBeenCalledWith(sessionId, expectedContext, TTL_SECONDS);
  });

  it('keeps only the newest 20 recent turns when patching', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';

    const incomingTurns: RedisSessionContext['recent_turns'] = [];

    for (let index = 0; index < 25; index += 1) {
      incomingTurns.push({
        speaker: index % 2 === 0 ? 'customer' : 'assistant',
        text: `turn-${index + 1}`,
      });
    }

    repository.get.mockResolvedValue(EMPTY_CONTEXT);

    const updatedContext = await service.patch(sessionId, {
      recent_turns: incomingTurns,
    });

    expect(updatedContext.recent_turns).toHaveLength(20);
    expect(updatedContext.recent_turns[0]).toEqual({
      speaker: 'assistant',
      text: 'turn-6',
    });
    expect(updatedContext.recent_turns.at(-1)).toEqual({
      speaker: 'customer',
      text: 'turn-25',
    });

    const [, savedContext, ttlSeconds] = repository.save.mock.calls[0];

    expect(savedContext.recent_turns).toHaveLength(20);
    expect(savedContext.recent_turns[0]?.text).toBe('turn-6');
    expect(ttlSeconds).toBe(TTL_SECONDS);
  });

  it('returns the cached context without querying Postgres', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const cachedContext: RedisSessionContext = {
      ...EMPTY_CONTEXT,
      recent_turns: [{ speaker: 'customer', text: 'Mau ayam crispy' }],
    };
    repository.get.mockResolvedValue(cachedContext);

    await expect(service.get(sessionId)).resolves.toEqual(cachedContext);
    expect(repository.findOrderBySessionId).not.toHaveBeenCalled();
  });

  it.each([
    ['draft', 'collecting'],
    ['awaiting_confirmation', 'awaiting_confirmation'],
    ['submitted', 'submitted'],
    ['preparing', 'submitted'],
    ['ready', 'submitted'],
    ['completed', 'submitted'],
    ['cancelled', 'cancelled'],
    ['expired', 'cancelled'],
  ] as const)(
    'rebuilds a missing Redis context from a %s order as phase %s',
    async (status, phase) => {
      const sessionId = '11111111-1111-4111-8111-111111111111';
      const orderId = '22222222-2222-4222-8222-222222222222';
      repository.findOrderBySessionId.mockResolvedValue({
        id: orderId,
        status,
        version: 3,
      });

      const expectedContext: RedisSessionContext = {
        ...EMPTY_CONTEXT,
        order_id: orderId,
        phase,
        draft_version: 3,
      };

      const recoveredContext = await service.get(sessionId);

      expect(recoveredContext).toEqual(expectedContext);
      expect(repository.create).toHaveBeenCalledWith(sessionId, expectedContext, TTL_SECONDS);
      expect(RedisSessionContextSchema.parse(recoveredContext)).toEqual(expectedContext);
    },
  );

  it('returns null and does not write Redis when the session has no order', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';

    await expect(service.get(sessionId)).resolves.toBeNull();
    expect(repository.findOrderBySessionId).toHaveBeenCalledWith(sessionId);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('recovers an expired context before applying a patch', async () => {
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const orderId = '22222222-2222-4222-8222-222222222222';
    repository.findOrderBySessionId.mockResolvedValue({
      id: orderId,
      status: 'awaiting_confirmation',
      version: 2,
    });

    const updatedContext = await service.patch(sessionId, {
      last_processed_request_id: '33333333-3333-4333-8333-333333333333',
    });

    expect(updatedContext).toEqual({
      ...EMPTY_CONTEXT,
      order_id: orderId,
      phase: 'awaiting_confirmation',
      draft_version: 2,
      last_processed_request_id: '33333333-3333-4333-8333-333333333333',
    });
    expect(repository.create).toHaveBeenCalledWith(
      sessionId,
      expect.objectContaining({ order_id: orderId }),
      TTL_SECONDS,
    );
    expect(repository.save).toHaveBeenCalledWith(sessionId, updatedContext, TTL_SECONDS);
  });
});
