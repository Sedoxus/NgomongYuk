import { z } from 'zod';
import { uuid } from '../common/primitives.js';
import { OrderItemSchema, OrderStatusSchema, OrderSummarySchema } from '../order/order.js';

/**
 * Kontrak untuk Kitchen Display System (KDS).
 * Bentuknya = OrderSummary + data yang dibutuhkan dapur (waktu, nomor menu,
 * siapa yang menangani). Semua field tambahan bersumber dari kolom yang sudah
 * ada di DB (`created_at`, `confirmed_at`, `menu_items.display_number`) —
 * `handledBy` opsional sampai kolomnya ditambahkan ke tabel `orders`.
 */

/** Status yang tampil di papan dapur, urut sesuai kolom Kanban. */
export const KitchenStatusSchema = z.enum(['submitted', 'preparing', 'ready']);
export type KitchenStatus = z.infer<typeof KitchenStatusSchema>;

export const KITCHEN_STATUSES = KitchenStatusSchema.options;

/** Transisi status yang boleh dilakukan dari layar dapur. */
export const KITCHEN_NEXT_STATUS: Record<KitchenStatus, OrderStatus> = {
  submitted: 'preparing',
  preparing: 'ready',
  ready: 'completed',
};

export const HandledBySchema = z.enum(['ai', 'staff']);
export type HandledBy = z.infer<typeof HandledBySchema>;

export const KitchenOrderItemSchema = OrderItemSchema.extend({
  /** Nomor merah di menu board; null kalau item sudah dihapus dari katalog. */
  displayNumber: z.number().int().nullable().optional().default(null),
});
export type KitchenOrderItem = z.infer<typeof KitchenOrderItemSchema>;

export const KitchenOrderSchema = OrderSummarySchema.extend({
  status: OrderStatusSchema,
  items: z.array(KitchenOrderItemSchema),
  /** ISO 8601. Dipakai untuk timer "sudah berapa lama" di kartu. */
  createdAt: z.string().optional().default(() => new Date().toISOString()),
  confirmedAt: z.string().nullable().optional().default(null),
  /** Opsional sampai kolom `handled_by` ada di tabel orders. */
  handledBy: HandledBySchema.optional(),
  /** Ada item dengan confidence NLU rendah → tampil badge "Perlu dicek". */
  needsReview: z.boolean().default(false),
});
export type KitchenOrder = z.infer<typeof KitchenOrderSchema>;

/** GET /orders/kitchen */
export const KitchenBoardResponseSchema = z.union([
  z.object({ orders: z.array(KitchenOrderSchema) }),
  z.array(KitchenOrderSchema).transform((orders) => ({ orders })),
]);
export type KitchenBoardResponse = z.infer<typeof KitchenBoardResponseSchema>;

/** PATCH /orders/:id/status — body. `version` untuk optimistic locking. */
export const UpdateOrderStatusRequestSchema = z.object({
  status: OrderStatusSchema,
  version: z.number().int().min(1),
});
export type UpdateOrderStatusRequest = z.infer<typeof UpdateOrderStatusRequestSchema>;

/** Event realtime yang dikirim API ke layar dapur (WebSocket). */
export const KitchenEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('order.created'), order: KitchenOrderSchema }),
  z.object({ type: z.literal('order.updated'), order: KitchenOrderSchema }),
  z.object({ type: z.literal('order.removed'), orderId: uuid }),
]);
export type KitchenEvent = z.infer<typeof KitchenEventSchema>;

type OrderStatus = z.infer<typeof OrderStatusSchema>;
