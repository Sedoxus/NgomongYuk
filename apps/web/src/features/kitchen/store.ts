import { create } from 'zustand';
import type { KitchenEvent, KitchenOrder, KitchenStatus } from '@ngomongyuk/contracts';
import { KITCHEN_NEXT_STATUS } from '@ngomongyuk/contracts';
import { kitchenRepository } from './index';

type KitchenState = {
  orders: KitchenOrder[];
  loading: boolean;
  error: string | null;
  /** id order yang sedang dikirim perubahan statusnya (untuk disable tombol). */
  pending: ReadonlySet<string>;
  /** Timestamp order terakhir masuk — dipakai untuk bunyi/animasi. */
  lastArrivalAt: number | null;

  load: () => Promise<void>;
  advance: (orderId: string) => Promise<void>;
  applyEvent: (event: KitchenEvent) => void;
  /** Muat data + subscribe realtime. Mengembalikan fungsi cleanup. */
  connect: () => () => void;
};

const BOARD_STATUSES: ReadonlySet<string> = new Set<KitchenStatus>([
  'submitted',
  'preparing',
  'ready',
]);

export const useKitchenStore = create<KitchenState>((set, get) => ({
  orders: [],
  loading: false,
  error: null,
  pending: new Set(),
  lastArrivalAt: null,

  async load() {
    set({ loading: true, error: null });
    try {
      const orders = await kitchenRepository.list();
      set({ orders: orders.filter((o) => BOARD_STATUSES.has(o.status)), loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : 'Gagal memuat' });
    }
  },

  async advance(orderId) {
    const order = get().orders.find((o) => o.id === orderId);
    if (!order || !BOARD_STATUSES.has(order.status)) return;
    const next = KITCHEN_NEXT_STATUS[order.status as KitchenStatus];

    set((s) => ({ pending: new Set(s.pending).add(orderId) }));
    try {
      const updated = await kitchenRepository.updateStatus(orderId, next, order.version);
      // Repository juga mengirim event, tapi kita terapkan langsung agar UI responsif.
      get().applyEvent(
        BOARD_STATUSES.has(updated.status)
          ? { type: 'order.updated', order: updated }
          : { type: 'order.removed', orderId },
      );
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Gagal mengubah status' });
      void get().load();
    } finally {
      set((s) => {
        const pending = new Set(s.pending);
        pending.delete(orderId);
        return { pending };
      });
    }
  },

  applyEvent(event) {
    set((s) => {
      switch (event.type) {
        case 'order.created': {
          if (s.orders.some((o) => o.id === event.order.id)) return s;
          return { orders: [...s.orders, event.order], lastArrivalAt: Date.now() };
        }
        case 'order.updated': {
          const exists = s.orders.some((o) => o.id === event.order.id);
          const orders = exists
            ? s.orders.map((o) => (o.id === event.order.id ? event.order : o))
            : [...s.orders, event.order];
          return { orders: orders.filter((o) => BOARD_STATUSES.has(o.status)) };
        }
        case 'order.removed':
          return { orders: s.orders.filter((o) => o.id !== event.orderId) };
      }
    });
  },

  connect() {
    void get().load();
    return kitchenRepository.subscribe((event) => get().applyEvent(event));
  },
}));
