import { z } from 'zod';
import { uuid } from '../common/primitives.js';
import { AssistantPhaseSchema } from '../assistant/assistant.js';
import { OrderActionTypeSchema } from '../order/order.js';

export const CreateSessionResponseSchema = z.strictObject({
  sessionId: uuid,
  phase: AssistantPhaseSchema,
});
export type CreateSessionResponse = z.infer<typeof CreateSessionResponseSchema>;

export const SessionRecommendationSchema = z.strictObject({
  rank: z.number().int().min(1),
  menu_item_id: uuid,
  name: z.string().min(1).max(160),
});
export type SessionRecommendation = z.infer<typeof SessionRecommendationSchema>;

export const PendingSessionActionSchema = z.strictObject({
  type: OrderActionTypeSchema,
  request_id: uuid,
});
export type PendingSessionAction = z.infer<typeof PendingSessionActionSchema>;

export const RecentTurnSchema = z.strictObject({
  speaker: z.enum(['customer', 'assistant']),
  text: z.string().min(1),
});
export type RecentTurn = z.infer<typeof RecentTurnSchema>;

/** Redis holds conversation pointers and context, never a second copy of the cart. */
export const RedisSessionContextSchema = z.strictObject({
  schema_version: z.literal(1),
  order_id: uuid.nullable(),
  phase: AssistantPhaseSchema,
  last_recommendations: z.array(SessionRecommendationSchema),
  last_mentioned_item_id: uuid.nullable(),
  pending_action: PendingSessionActionSchema.nullable(),
  recent_turns: z.array(RecentTurnSchema),
  last_processed_request_id: uuid.nullable(),
  draft_version: z.number().int().min(1).nullable(),
});
export type RedisSessionContext = z.infer<typeof RedisSessionContextSchema>;
