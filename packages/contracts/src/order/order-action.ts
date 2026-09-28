import { z } from 'zod';
import type { ToolName } from '../assistant/assistant.js';
import { quantity, uuid } from '../common/primitives.js';

/** Tool arguments deliberately exclude prices; the backend reads them from Postgres. */
export const SearchMenuInputSchema = z.strictObject({
  query: z.string().trim().min(1).optional(),
  taste: z.string().trim().min(1).optional(),
});
export type SearchMenuInput = z.infer<typeof SearchMenuInputSchema>;

export const GetSpecialsInputSchema = z.strictObject({});
export type GetSpecialsInput = z.infer<typeof GetSpecialsInputSchema>;

export const GetOrderSummaryInputSchema = z.strictObject({});
export type GetOrderSummaryInput = z.infer<typeof GetOrderSummaryInputSchema>;

const AddItemInputSchema = z.strictObject({
  menuItemId: uuid,
  quantity,
  modifierNotes: z.string().trim().min(1).nullable().optional(),
});

export const AddItemsInputSchema = z.strictObject({
  requestId: uuid,
  items: z.array(AddItemInputSchema).min(1),
});
export type AddItemsInput = z.infer<typeof AddItemsInputSchema>;

export const RemoveItemInputSchema = z.strictObject({
  requestId: uuid,
  orderItemId: uuid,
});
export type RemoveItemInput = z.infer<typeof RemoveItemInputSchema>;

export const UpdateQuantityInputSchema = z.strictObject({
  requestId: uuid,
  orderItemId: uuid,
  quantity,
});
export type UpdateQuantityInput = z.infer<typeof UpdateQuantityInputSchema>;

export const UpdateNoteInputSchema = z.strictObject({
  requestId: uuid,
  orderItemId: uuid,
  modifierNotes: z.string().trim().min(1).nullable(),
});
export type UpdateNoteInput = z.infer<typeof UpdateNoteInputSchema>;

export const ConfirmOrderInputSchema = z.strictObject({
  requestId: uuid,
});
export type ConfirmOrderInput = z.infer<typeof ConfirmOrderInputSchema>;

/** Shared allowlist for registry validation; session/turn IDs come from trusted context. */
export const ToolInputSchemas = {
  search_menu: SearchMenuInputSchema,
  get_specials: GetSpecialsInputSchema,
  get_order_summary: GetOrderSummaryInputSchema,
  add_items: AddItemsInputSchema,
  remove_item: RemoveItemInputSchema,
  update_quantity: UpdateQuantityInputSchema,
  update_note: UpdateNoteInputSchema,
  confirm_order: ConfirmOrderInputSchema,
} satisfies Record<ToolName, z.ZodType>;

export type ToolInput<Name extends keyof typeof ToolInputSchemas> = z.infer<
  (typeof ToolInputSchemas)[Name]
>;
