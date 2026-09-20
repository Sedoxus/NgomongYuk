import { create } from 'zustand';
import type { KitchenEvent, KitchenOrder } from '@ngomongyuk/contracts';
import { kitchenRepository } from './index';

/** Berapa tile yang muat di layar; sisanya menunggu di antrean. */
export const BOARD_SLOTS = 8;

type KitchenState = {
  /** Semua order aktif, urut dari yang paling lama. */
  orders: KitchenOrder[];
  loading: boolean;
  error: string | null;
  /** Order yang barusan di-bump — bisa di-undo. */
  lastBumped: KitchenOrder | null;
  /** Timestamp order terakhir masuk — dipakai untuk bunyi. */
  lastArrivalAt: number | null;

  load: () => Promise<void>;
  /** Hilangkan tile: order selesai. */
  bump: (orderId: string) => Promise<void>;
  /** Kembalikan order yang barusan di-bump. */
  undo: () => Promise<void>;
  applyEvent: (event: KitchenEvent) => void;
  /** Muat data + subscribe realtime. Mengembalikan fungsi cleanup. */
  connect: () => () => void;
};

const ACTIVE = new Set(['submitted', 'preparing', 'ready']);

function startedAt(o: KitchenOrder): number {
  return new Date(o.confirmedAt ?? o.createdAt).getTime();
}

function sortByAge(orders: KitchenOrder[]): KitchenOrder[] {
  return [...orders].sort((a, b) => startedAt(a) - startedAt(b));
}

export const useKitchenStore = create<KitchenState>((set, get) => ({
  orders: [],
  loading: false,
  error: null,
  lastBumped: null,
  lastArrivalAt: null,

  async load() {
    set({ loading: true, error: null });
    try {
      const orders = await kitchenRepository.list();
      set({ orders: sortByAge(orders.filter((o) => ACTIVE.has(o.status))), loading: false });
    } catch (err) {
      set({ loading: false, error: err instanceof Error ? err.message : 'Gagal memuat' });
    }
  },

  async bump(orderId) {
    const order = get().orders.find((o) => o.id === orderId);
    if (!order) return;
    // Optimistis: tile langsung hilang, server menyusul.
    set((s) => ({ orders: s.orders.filter((o) => o.id !== orderId), lastBumped: order }));
    try {
      const updated = await kitchenRepository.updateStatus(orderId, 'completed', order.version);
      set({ lastBumped: updated });
    } catch (err) {
      set({
        error: err instanceof Error ? err.message : 'Gagal menyelesaikan order',
        lastBumped: null,
      });
      void get().load();
    }
  },

  async undo() {
    const order = get().lastBumped;
    if (!order) return;
    set({ lastBumped: null });
    try {
      const restored = await kitchenRepository.updateStatus(order.id, 'submitted', order.version);
      get().applyEvent({ type: 'order.updated', order: restored });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : 'Gagal membatalkan' });
      void get().load();
    }
  },

  applyEvent(event) {
    set((s) => {
      switch (event.type) {
        case 'order.created': {
          if (s.orders.some((o) => o.id === event.order.id)) return s;
          return { orders: sortByAge([...s.orders, event.order]), lastArrivalAt: Date.now() };
        }
        case 'order.updated': {
          const rest = s.orders.filter((o) => o.id !== event.order.id);
          if (!ACTIVE.has(event.order.status)) return { orders: rest };
          return { orders: sortByAge([...rest, event.order]) };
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
