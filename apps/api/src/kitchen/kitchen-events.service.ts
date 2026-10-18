import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { KitchenEvent, KitchenOrder, OrderSummary } from '@ngomongyuk/contracts';

function ensureKitchenOrder(order: KitchenOrder | OrderSummary): KitchenOrder {
  const raw = order as unknown as Record<string, unknown>;
  const rawItems = Array.isArray(raw.items) ? (raw.items as Record<string, unknown>[]) : [];
  return {
    id: String(order.id),
    sessionId: String(order.sessionId),
    orderNumber: order.orderNumber ? String(order.orderNumber) : null,
    status: order.status,
    totalAmountRupiah: Number(order.totalAmountRupiah),
    version: Number(order.version),
    confirmedVia: order.confirmedVia ?? null,
    createdAt:
      typeof raw.createdAt === 'string'
        ? raw.createdAt
        : raw.createdAt instanceof Date
          ? raw.createdAt.toISOString()
          : new Date().toISOString(),
    confirmedAt:
      typeof raw.confirmedAt === 'string'
        ? raw.confirmedAt
        : raw.confirmedAt instanceof Date
          ? raw.confirmedAt.toISOString()
          : null,
    handledBy: raw.handledBy === 'staff' ? 'staff' : raw.handledBy === 'ai' ? 'ai' : undefined,
    needsReview: Boolean(raw.needsReview),
    items: rawItems.map((item) => ({
      id: String(item.id),
      menuItemId: String(item.menuItemId),
      displayNumber: typeof item.displayNumber === 'number' ? item.displayNumber : null,
      itemNameSnapshot: String(item.itemNameSnapshot),
      unitPriceRupiah: Number(item.unitPriceRupiah),
      quantity: Number(item.quantity),
      modifierNotes: typeof item.modifierNotes === 'string' ? item.modifierNotes : null,
      lineTotalRupiah: Number(item.lineTotalRupiah),
    })),
  };
}

@Injectable()
export class KitchenEventsService {
  private eventSubject = new Subject<KitchenEvent>();

  get events$() {
    return this.eventSubject.asObservable();
  }

  emitOrderCreated(order: KitchenOrder | OrderSummary) {
    this.eventSubject.next({
      type: 'order.created',
      order: ensureKitchenOrder(order),
    });
  }

  emitOrderUpdated(order: KitchenOrder | OrderSummary) {
    this.eventSubject.next({
      type: 'order.updated',
      order: ensureKitchenOrder(order),
    });
  }

  emitEvent(event: KitchenEvent) {
    this.eventSubject.next(event);
  }
}
