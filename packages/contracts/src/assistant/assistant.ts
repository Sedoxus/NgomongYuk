import { z } from 'zod';
import { confidence, uuid } from '../common/primitives.js';
import { OrderSummarySchema } from '../order/order.js';

export const AssistantPhaseSchema = z.enum([
  'collecting',
  'awaiting_confirmation',
  'submitted',
  'cancelled',
]);
export type AssistantPhase = z.infer<typeof AssistantPhaseSchema>;

export const ToolNameSchema = z.enum([
  'search_menu',
  'get_specials',
  'get_order_summary',
  'add_items',
  'remove_item',
  'update_quantity',
  'update_note',
  'confirm_order',
]);
export type ToolName = z.infer<typeof ToolNameSchema>;

export const NluIntentSchema = z.enum([
  'greeting',
  'query_menu',
  'recommendation',
  'open_question',
  'add_order',
  'remove_item',
  'update_quantity',
  'update_note',
  'order_summary',
  'confirm_order',
  'cancel_order',
  'repeat',
  'contextual_followup',
  'unknown',
]);
export type NluIntent = z.infer<typeof NluIntentSchema>;

export const NluSlotTypeSchema = z.enum(['menu', 'quantity', 'variant', 'menu_number', 'menu_ref']);
export type NluSlotType = z.infer<typeof NluSlotTypeSchema>;

export const NluSlotSchema = z.object({
  type: NluSlotTypeSchema,
  value: z.union([z.string(), z.number().int()]),
  score: confidence,
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  menu_item_id: uuid.nullable(),
  display_number: z.number().int().nullable(),
});
export type NluSlot = z.infer<typeof NluSlotSchema>;

/** Shape returned by the Python NLU `/parse` endpoint. */
export const NluPredictionSchema = z.object({
  text: z.string().min(1),
  normalized: z.string(),
  tokens: z.array(z.string()),
  intent: NluIntentSchema,
  confidence,
  slots: z.array(NluSlotSchema),
  tags: z.array(z.string()),
  needs_review: z.boolean(),
  engine: z.enum(['rules', 'model']),
});
export type NluPrediction = z.infer<typeof NluPredictionSchema>;

export const AssistantTurnRequestSchema = z.strictObject({
  sessionId: uuid,
  // ASR currently emits a monotonically increasing utterance_id; callers
  // serialize it as a string so the shared API contract stays transport-safe.
  turnId: z.string().trim().min(1),
  requestId: uuid,
  text: z.string().trim().min(1),
});
export type AssistantTurnRequest = z.infer<typeof AssistantTurnRequestSchema>;

export const AssistantTurnResponseSchema = z.strictObject({
  turnId: z.string().trim().min(1),
  prediction: NluPredictionSchema,
  executedTool: ToolNameSchema.nullable(),
  phase: AssistantPhaseSchema,
  responseText: z.string(),
  order: OrderSummarySchema.nullable(),
  needsClarification: z.boolean(),
});
export type AssistantTurnResponse = z.infer<typeof AssistantTurnResponseSchema>;
