import { create } from 'zustand';
import {
  KITCHEN_NEXT_STATUS,
  type KitchenEvent,
  type KitchenOrder,
  type KitchenStatus,
} from '@ngomongyuk/contracts';
import { kitchenRepository } from './index';

/** Berapa tile yang muat di layar; sisanya menunggu di antrean. */
export const BOARD_SLOTS = 8;

type KitchenState = {
  /** Semua order aktif, urut dari yang paling lama. */
  orders: KitchenOrder[];
  loading: boolean;
  error: string | null;
  /** Timestamp order terakhir masuk — dipakai untuk bunyi. */
  lastArrivalAt: number | null;

  load: () => Promise<void>;
  /** Bump order ke status legal berikutnya (submitted -> preparing -> ready -> completed). */
  bump: (orderId: string) => Promise<void>;
  applyEvent: (event: KitchenEvent) => void;
  /** Muat data + subscribe realtime via SSE. Mengembalikan fungsi cleanup. */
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

    const nextStatus = KITCHEN_NEXT_STATUS[order.status as KitchenStatus];
    if (!nextStatus) return;

    if (nextStatus === 'completed') {
      // Optimistis: tile langsung hilang dari papan
      set((s) => ({ orders: s.orders.filter((o) => o.id !== orderId) }));
    } else {
      // Optimistis: naikkan status dan versi
      set((s) => ({
        orders: s.orders.map((o) =>
          o.id === orderId ? { ...o, status: nextStatus, version: o.version + 1 } : o,
        ),
      }));
    }

    try {
      const updated = await kitchenRepository.updateStatus(orderId, nextStatus, order.version);
      if (nextStatus !== 'completed') {
        set((s) => ({
          orders: s.orders.map((o) => (o.id === orderId ? updated : o)),
        }));
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Gagal memperbarui status order';
      await get().load();
      set({ error: errorMsg });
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
    return kitchenRepository.subscribe(
      (event) => get().applyEvent(event),
      () => void get().load(),
    );
  },
}));
