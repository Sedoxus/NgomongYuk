import type {
  KitchenEvent,
  KitchenOrder,
  KitchenOrderItem,
  OrderStatus,
} from '@ngomongyuk/contracts';
import type { KitchenRepository } from './repository';

/**
 * Implementasi in-memory untuk demo tanpa backend. Bentuk datanya sengaja
 * persis KitchenOrder dari contracts, supaya komponen tidak tahu bedanya.
 */

type MenuSeed = { id: string; displayNumber: number; name: string; priceRupiah: number };

// Meniru seed di apps/api/prisma/seed.ts (id dibuat deterministik agar stabil).
const MENU: MenuSeed[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    displayNumber: 1,
    name: 'Ayam Crispy',
    priceRupiah: 18000,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    displayNumber: 2,
    name: 'Es Teh Manis',
    priceRupiah: 6000,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    displayNumber: 3,
    name: 'Mango Yogurt',
    priceRupiah: 22000,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    displayNumber: 4,
    name: 'Chicken Burger',
    priceRupiah: 22000,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    displayNumber: 5,
    name: 'Kentang Goreng',
    priceRupiah: 10000,
  },
];

const NOTES = [null, 'pedas', 'tanpa es', 'original', 'saus extra', null];

let orderCounter = 12;

function uuid(): string {
  return crypto.randomUUID();
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function makeItem(menu: MenuSeed, quantity: number, note: string | null): KitchenOrderItem {
  return {
    id: uuid(),
    menuItemId: menu.id,
    displayNumber: menu.displayNumber,
    itemNameSnapshot: menu.name,
    unitPriceRupiah: menu.priceRupiah,
    quantity,
    modifierNotes: note,
    lineTotalRupiah: menu.priceRupiah * quantity,
  };
}

function makeOrder(
  status: OrderStatus,
  ageSeconds: number,
  overrides: Partial<KitchenOrder> = {},
): KitchenOrder {
  orderCounter += 1;
  const itemCount = 1 + Math.floor(Math.random() * 3);
  const chosen = [...MENU].sort(() => Math.random() - 0.5).slice(0, itemCount);
  const items = chosen.map((m) => makeItem(m, 1 + Math.floor(Math.random() * 2), pick(NOTES)));
  const createdAt = new Date(Date.now() - ageSeconds * 1000).toISOString();
  return {
    id: uuid(),
    sessionId: uuid(),
    orderNumber: `#${String(orderCounter).padStart(3, '0')}`,
    status,
    totalAmountRupiah: items.reduce((sum, i) => sum + i.lineTotalRupiah, 0),
    version: 1,
    confirmedVia: 'voice',
    items,
    createdAt,
    confirmedAt: createdAt,
    handledBy: Math.random() < 0.8 ? 'ai' : 'staff',
    needsReview: Math.random() < 0.3,
    ...overrides,
  };
}

export class MockKitchenRepository implements KitchenRepository {
  private orders: KitchenOrder[] = [
    makeOrder('submitted', 319),
    makeOrder('submitted', 157),
    makeOrder('submitted', 46),
    makeOrder('submitted', 6),
  ];
  /** Order yang sudah di-bump, disimpan supaya bisa di-undo. */
  private completed = new Map<string, KitchenOrder>();
  private listeners = new Set<(event: KitchenEvent) => void>();

  async list(): Promise<KitchenOrder[]> {
    await delay(200);
    return structuredClone(this.orders);
  }

  async updateStatus(orderId: string, status: OrderStatus, version: number): Promise<KitchenOrder> {
    await delay(150);
    const order = this.orders.find((o) => o.id === orderId) ?? this.completed.get(orderId);
    if (!order) throw new Error('Order tidak ditemukan');
    if (order.version !== version) throw new Error('Order sudah berubah, muat ulang');
    order.status = status;
    order.version += 1;
    const snapshot = structuredClone(order);
    if (status === 'completed' || status === 'cancelled') {
      this.orders = this.orders.filter((o) => o.id !== orderId);
      this.completed.set(orderId, order);
      this.emit({ type: 'order.removed', orderId });
    } else {
      // Undo: kembalikan ke papan kalau sebelumnya sudah dihapus.
      if (this.completed.delete(orderId)) this.orders.push(order);
      this.emit({ type: 'order.updated', order: snapshot });
    }
    return snapshot;
  }

  subscribe(onEvent: (event: KitchenEvent) => void): () => void {
    this.listeners.add(onEvent);
    return () => this.listeners.delete(onEvent);
  }

  /** Dev: simulasi order baru masuk dari OCB. */
  simulateIncomingOrder(): void {
    const order = makeOrder('submitted', 0);
    this.orders.push(order);
    this.emit({ type: 'order.created', order: structuredClone(order) });
  }

  private emit(event: KitchenEvent): void {
    for (const l of this.listeners) l(event);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
