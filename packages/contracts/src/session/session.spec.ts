import { describe, expect, it } from 'vitest';
import { CreateSessionResponseSchema, RedisSessionContextSchema } from './session.js';

const sessionId = '550e8400-e29b-41d4-a716-446655440000';

describe('session contracts', () => {
  it('accepts a session response with a UUID and the initial phase', () => {
    expect(CreateSessionResponseSchema.safeParse({ sessionId, phase: 'collecting' }).success).toBe(
      true,
    );
  });

  it('rejects an invalid session UUID', () => {
    expect(
      CreateSessionResponseSchema.safeParse({ sessionId: 'not-a-uuid', phase: 'collecting' })
        .success,
    ).toBe(false);
  });

  it('accepts an empty versioned Redis context without an order', () => {
    expect(
      RedisSessionContextSchema.safeParse({
        schema_version: 1,
        order_id: null,
        phase: 'collecting',
        last_recommendations: [],
        last_mentioned_item_id: null,
        pending_action: null,
        recent_turns: [],
        last_processed_request_id: null,
        draft_version: null,
      }).success,
    ).toBe(true);
  });

  it('rejects cart data so Redis cannot become a second order source of truth', () => {
    expect(
      RedisSessionContextSchema.safeParse({
        schema_version: 1,
        order_id: null,
        phase: 'collecting',
        last_recommendations: [],
        last_mentioned_item_id: null,
        pending_action: null,
        recent_turns: [],
        last_processed_request_id: null,
        draft_version: null,
        items: [],
        total_amount_rupiah: 0,
      }).success,
    ).toBe(false);
  });
});
