import { z } from 'zod';
import { uuid, rupiah, quantity } from '../common/primitives.js';

/**
 * Kontrak publik untuk order/cart. Nilai enum sengaja dibuat persis sama
 * dengan enum database (ERD) agar tidak ada penyimpangan antar lapisan.
 */

/** Status order sesuai enum `order_status` di database. */
export const OrderStatusSchema = z.enum([
  'draft',
  'awaiting_confirmation',
  'submitted',
  'preparing',
  'ready',
  'completed',
  'cancelled',
  'expired',
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

/** Kanal konfirmasi sesuai enum `confirmation_channel`. */
export const ConfirmationChannelSchema = z.enum(['voice', 'button']);
export type ConfirmationChannel = z.infer<typeof ConfirmationChannelSchema>;

/** Jenis aksi order sesuai enum `order_action_type`. */
export const OrderActionTypeSchema = z.enum([
  'add_items',
  'remove_item',
  'update_quantity',
  'update_note',
  'confirm_order',
]);
export type OrderActionType = z.infer<typeof OrderActionTypeSchema>;

/** Satu baris item di dalam order (snapshot nama & harga saat ditambahkan). */
export const OrderItemSchema = z.object({
  id: uuid,
  menuItemId: uuid,
  itemNameSnapshot: z.string().min(1).max(160),
  unitPriceRupiah: rupiah,
  quantity,
  modifierNotes: z.string().nullable(),
  lineTotalRupiah: rupiah,
});
export type OrderItem = z.infer<typeof OrderItemSchema>;

/** Ringkasan order yang dibaca dari Postgres untuk ditampilkan ke user/kitchen. */
export const OrderSummarySchema = z.object({
  id: uuid,
  sessionId: uuid,
  orderNumber: z.string().max(32).nullable(),
  status: OrderStatusSchema,
  totalAmountRupiah: rupiah,
  version: z.number().int().min(1),
  confirmedVia: ConfirmationChannelSchema.nullable(),
  items: z.array(OrderItemSchema),
});
export type OrderSummary = z.infer<typeof OrderSummarySchema>;
