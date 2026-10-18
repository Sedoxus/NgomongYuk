import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KitchenEvent, KitchenOrder } from '@ngomongyuk/contracts';
import { useKitchenStore } from '../src/features/kitchen/store';
import { kitchenRepository } from '../src/features/kitchen';

vi.mock('../src/features/kitchen', () => ({
  kitchenRepository: {
    list: vi.fn(),
    updateStatus: vi.fn(),
    subscribe: vi.fn(),
  },
  isMockDataSource: false,
}));

const mockOrder1: KitchenOrder = {
  id: 'order-1',
  sessionId: 'sess-1',
  orderNumber: 'A001',
  status: 'submitted',
  version: 1,
  totalAmountRupiah: 20000,
  createdAt: '2026-10-01T10:00:00.000Z',
  confirmedAt: '2026-10-01T10:01:00.000Z',
  needsReview: false,
  items: [
    {
      id: 'item-1',
      menuItemId: 'm-1',
      displayNumber: 1,
      itemNameSnapshot: 'Ayam Crispy',
      priceRupiahSnapshot: 20000,
      quantity: 1,
      modifierNotes: 'pedas',
    },
  ],
};

const mockOrder2: KitchenOrder = {
  id: 'order-2',
  sessionId: 'sess-2',
  orderNumber: 'A002',
  status: 'preparing',
  version: 2,
  totalAmountRupiah: 15000,
  createdAt: '2026-10-01T09:30:00.000Z', // older
  confirmedAt: '2026-10-01T09:31:00.000Z',
  needsReview: false,
  items: [
    {
      id: 'item-2',
      menuItemId: 'm-2',
      displayNumber: 2,
      itemNameSnapshot: 'Es Teh Manis',
      priceRupiahSnapshot: 15000,
      quantity: 1,
      modifierNotes: null,
    },
  ],
};

describe('useKitchenStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useKitchenStore.setState({
      orders: [],
      loading: false,
      error: null,
      lastArrivalAt: null,
    });
  });

  describe('load', () => {
    it('fetches active orders and sorts them oldest first', async () => {
      vi.mocked(kitchenRepository.list).mockResolvedValue([mockOrder1, mockOrder2]);

      await useKitchenStore.getState().load();

      const orders = useKitchenStore.getState().orders;
      expect(orders).toHaveLength(2);
      // mockOrder2 is older than mockOrder1
      expect(orders[0].id).toBe('order-2');
      expect(orders[1].id).toBe('order-1');
      expect(useKitchenStore.getState().loading).toBe(false);
      expect(useKitchenStore.getState().error).toBeNull();
    });

    it('sets error message when fetch fails', async () => {
      vi.mocked(kitchenRepository.list).mockRejectedValue(new Error('Network error'));

      await useKitchenStore.getState().load();

      expect(useKitchenStore.getState().orders).toHaveLength(0);
      expect(useKitchenStore.getState().loading).toBe(false);
      expect(useKitchenStore.getState().error).toBe('Network error');
    });
  });

  describe('bump', () => {
    it('transitions submitted to preparing and updates state', async () => {
      useKitchenStore.setState({ orders: [mockOrder1] });
      const updatedOrder: KitchenOrder = { ...mockOrder1, status: 'preparing', version: 2 };
      vi.mocked(kitchenRepository.updateStatus).mockResolvedValue(updatedOrder);

      await useKitchenStore.getState().bump(mockOrder1.id);

      expect(kitchenRepository.updateStatus).toHaveBeenCalledWith('order-1', 'preparing', 1);
      const orders = useKitchenStore.getState().orders;
      expect(orders[0].status).toBe('preparing');
      expect(orders[0].version).toBe(2);
    });

    it('transitions preparing to ready', async () => {
      useKitchenStore.setState({ orders: [mockOrder2] });
      const updatedOrder: KitchenOrder = { ...mockOrder2, status: 'ready', version: 3 };
      vi.mocked(kitchenRepository.updateStatus).mockResolvedValue(updatedOrder);

      await useKitchenStore.getState().bump(mockOrder2.id);

      expect(kitchenRepository.updateStatus).toHaveBeenCalledWith('order-2', 'ready', 2);
      expect(useKitchenStore.getState().orders[0].status).toBe('ready');
    });

    it('transitions ready to completed by removing tile from board', async () => {
      const readyOrder: KitchenOrder = { ...mockOrder1, status: 'ready', version: 3 };
      useKitchenStore.setState({ orders: [readyOrder] });
      const completedOrder: KitchenOrder = { ...readyOrder, status: 'completed', version: 4 };
      vi.mocked(kitchenRepository.updateStatus).mockResolvedValue(completedOrder);

      await useKitchenStore.getState().bump(readyOrder.id);

      expect(kitchenRepository.updateStatus).toHaveBeenCalledWith('order-1', 'completed', 3);
      expect(useKitchenStore.getState().orders).toHaveLength(0);
    });

    it('reloads orders when version is stale or update fails with 409', async () => {
      useKitchenStore.setState({ orders: [mockOrder1] });
      vi.mocked(kitchenRepository.updateStatus).mockRejectedValue(new Error('Order sudah berubah, muat ulang'));
      vi.mocked(kitchenRepository.list).mockResolvedValue([
        { ...mockOrder1, version: 2, status: 'preparing' },
      ]);

      await useKitchenStore.getState().bump(mockOrder1.id);

      expect(useKitchenStore.getState().error).toBe('Order sudah berubah, muat ulang');
      expect(kitchenRepository.list).toHaveBeenCalled();
      expect(useKitchenStore.getState().orders[0].status).toBe('preparing');
    });
  });

  describe('applyEvent', () => {
    it('appends order.created without duplicates', () => {
      useKitchenStore.setState({ orders: [mockOrder1] });

      // Duplicate event
      useKitchenStore.getState().applyEvent({
        type: 'order.created',
        order: mockOrder1,
      });
      expect(useKitchenStore.getState().orders).toHaveLength(1);

      // New order
      useKitchenStore.getState().applyEvent({
        type: 'order.created',
        order: mockOrder2,
      });
      expect(useKitchenStore.getState().orders).toHaveLength(2);
      expect(useKitchenStore.getState().lastArrivalAt).not.toBeNull();
    });

    it('updates order on order.updated or removes if no longer active', () => {
      useKitchenStore.setState({ orders: [mockOrder1] });

      // Update to preparing
      useKitchenStore.getState().applyEvent({
        type: 'order.updated',
        order: { ...mockOrder1, status: 'preparing', version: 2 },
      });
      expect(useKitchenStore.getState().orders[0].status).toBe('preparing');

      // Update to completed removes from board
      useKitchenStore.getState().applyEvent({
        type: 'order.updated',
        order: { ...mockOrder1, status: 'completed', version: 3 },
      });
      expect(useKitchenStore.getState().orders).toHaveLength(0);
    });

    it('removes order on order.removed', () => {
      useKitchenStore.setState({ orders: [mockOrder1, mockOrder2] });

      useKitchenStore.getState().applyEvent({
        type: 'order.removed',
        orderId: mockOrder1.id,
      });

      expect(useKitchenStore.getState().orders).toHaveLength(1);
      expect(useKitchenStore.getState().orders[0].id).toBe(mockOrder2.id);
    });
  });

  describe('connect', () => {
    it('subscribes to realtime events and refetches on reconnect', async () => {
      let registeredOnEvent: ((event: KitchenEvent) => void) | undefined;
      let registeredOnReconnect: (() => void) | undefined;
      vi.mocked(kitchenRepository.subscribe).mockImplementation((onEvent, onReconnect) => {
        registeredOnEvent = onEvent;
        registeredOnReconnect = onReconnect;
        return vi.fn();
      });
      vi.mocked(kitchenRepository.list).mockResolvedValue([mockOrder1]);

      useKitchenStore.getState().connect();

      expect(kitchenRepository.list).toHaveBeenCalledTimes(1);
      expect(kitchenRepository.subscribe).toHaveBeenCalled();

      // Trigger reconnect
      registeredOnReconnect?.();
      expect(kitchenRepository.list).toHaveBeenCalledTimes(2);
      await Promise.resolve();

      // Trigger event
      registeredOnEvent?.({
        type: 'order.created',
        order: mockOrder2,
      });
      expect(useKitchenStore.getState().orders).toHaveLength(2);
    });
  });
});
