import {
  KitchenBoardResponseSchema,
  KitchenEventSchema,
  KitchenOrderSchema,
  type KitchenEvent,
  type KitchenOrder,
  type OrderStatus,
  type UpdateOrderStatusRequest,
} from '@ngomongyuk/contracts';
import type { KitchenRepository } from './repository';

/**
 * Implementasi ke NestJS API:
 *   GET   /api/orders/kitchen              -> KitchenOrder[]
 *   PATCH /api/orders/kitchen/:id/status   -> KitchenOrder (body: UpdateOrderStatusRequest)
 *   SSE   /api/orders/kitchen/events       -> KitchenEvent
 */
export class HttpKitchenRepository implements KitchenRepository {
  private readonly baseUrl: string;

  constructor(baseUrl = import.meta.env.VITE_API_URL ?? '') {
    this.baseUrl = baseUrl;
  }

  async list(): Promise<KitchenOrder[]> {
    const res = await fetch(`${this.baseUrl}/api/orders/kitchen`);
    if (!res.ok) throw new Error(`Gagal memuat order dapur (${res.status})`);
    return KitchenBoardResponseSchema.parse(await res.json()).orders;
  }

  async updateStatus(orderId: string, status: OrderStatus, version: number): Promise<KitchenOrder> {
    const body: UpdateOrderStatusRequest = { status, version };
    const res = await fetch(`${this.baseUrl}/api/orders/kitchen/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 409) throw new Error('Order sudah berubah, muat ulang');
    if (!res.ok) throw new Error(`Gagal mengubah status (${res.status})`);
    return KitchenOrderSchema.parse(await res.json());
  }

  subscribe(onEvent: (event: KitchenEvent) => void, onReconnect?: () => void): () => void {
    let source: EventSource | null = null;
    let closed = false;
    let hadError = false;

    const connect = () => {
      if (closed) return;
      source = new EventSource(`${this.baseUrl}/api/orders/kitchen/events`);

      source.onopen = () => {
        if (hadError) {
          hadError = false;
          onReconnect?.();
        }
      };

      source.onmessage = (msg) => {
        try {
          const raw = JSON.parse(String(msg.data));
          const parsed = KitchenEventSchema.safeParse(raw);
          if (parsed.success) {
            onEvent(parsed.data);
          } else if (raw?.type === 'order.created' || raw?.type === 'order.updated') {
            const rawOrder = raw.order ?? raw;
            const fallbackOrder = {
              ...rawOrder,
              createdAt: rawOrder.createdAt ?? new Date().toISOString(),
              confirmedAt: rawOrder.confirmedAt ?? null,
              items: (rawOrder.items ?? []).map((it: Record<string, unknown>) => ({
                ...it,
                displayNumber: typeof it.displayNumber === 'number' ? it.displayNumber : null,
              })),
            };
            onEvent({ type: raw.type, order: fallbackOrder });
          } else if (raw && raw.id && raw.status) {
            onEvent({ type: 'order.updated', order: raw });
          }
        } catch {
          // ignore parsing error or heartbeat
        }
      };

      source.onerror = () => {
        hadError = true;
      };
    };

    connect();

    return () => {
      closed = true;
      source?.close();
    };
  }
}
