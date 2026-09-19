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
 * Implementasi ke NestJS API. Endpoint yang diharapkan (lihat README):
 *   GET   /api/orders/kitchen          -> KitchenBoardResponse
 *   PATCH /api/orders/:id/status       -> KitchenOrder   (body: UpdateOrderStatusRequest)
 *   WS    /api/ws/kitchen              -> KitchenEvent (JSON per pesan)
 * Semua response divalidasi dengan Zod dari contracts, jadi kalau backend
 * menyimpang dari kontrak, error muncul di sini — bukan di komponen.
 */
export class HttpKitchenRepository implements KitchenRepository {
  private readonly baseUrl: string;
  private readonly wsUrl: string;

  constructor(baseUrl = import.meta.env.VITE_API_URL ?? '', wsUrl?: string) {
    this.baseUrl = baseUrl;
    this.wsUrl = wsUrl ?? import.meta.env.VITE_KITCHEN_WS_URL ?? deriveWsUrl(baseUrl);
  }

  async list(): Promise<KitchenOrder[]> {
    const res = await fetch(`${this.baseUrl}/api/orders/kitchen`);
    if (!res.ok) throw new Error(`Gagal memuat order dapur (${res.status})`);
    return KitchenBoardResponseSchema.parse(await res.json()).orders;
  }

  async updateStatus(orderId: string, status: OrderStatus, version: number): Promise<KitchenOrder> {
    const body: UpdateOrderStatusRequest = { status, version };
    const res = await fetch(`${this.baseUrl}/api/orders/${orderId}/status`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.status === 409) throw new Error('Order sudah berubah, muat ulang');
    if (!res.ok) throw new Error(`Gagal mengubah status (${res.status})`);
    return KitchenOrderSchema.parse(await res.json());
  }

  subscribe(onEvent: (event: KitchenEvent) => void): () => void {
    let socket: WebSocket | null = null;
    let closed = false;
    let retry = 1000;

    const connect = () => {
      if (closed) return;
      socket = new WebSocket(this.wsUrl);
      socket.onmessage = (msg) => {
        const parsed = KitchenEventSchema.safeParse(JSON.parse(String(msg.data)));
        if (parsed.success) onEvent(parsed.data);
      };
      socket.onopen = () => {
        retry = 1000;
      };
      socket.onclose = () => {
        if (closed) return;
        setTimeout(connect, retry);
        retry = Math.min(retry * 2, 15000);
      };
    };
    connect();

    return () => {
      closed = true;
      socket?.close();
    };
  }
}

function deriveWsUrl(baseUrl: string): string {
  const origin = baseUrl || window.location.origin;
  return origin.replace(/^http/, 'ws') + '/api/ws/kitchen';
}
