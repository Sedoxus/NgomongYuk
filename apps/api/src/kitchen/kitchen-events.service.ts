import { Injectable } from '@nestjs/common';
import { Subject } from 'rxjs';
import type { KitchenEvent, KitchenOrder, OrderSummary } from '@ngomongyuk/contracts';

function ensureKitchenOrder(order: KitchenOrder | OrderSummary): KitchenOrder {
  const o = order as unknown as Record<string, any>;
  return {
    id: String(o.id),
    sessionId: String(o.sessionId),
    orderNumber: o.orderNumber ? String(o.orderNumber) : null,
    status: o.status,
    totalAmountRupiah: Number(o.totalAmountRupiah),
    version: Number(o.version),
    confirmedVia: o.confirmedVia ?? null,
    createdAt:
      typeof o.createdAt === 'string'
        ? o.createdAt
        : o.createdAt instanceof Date
          ? o.createdAt.toISOString()
          : new Date().toISOString(),
    confirmedAt:
      typeof o.confirmedAt === 'string'
        ? o.confirmedAt
        : o.confirmedAt instanceof Date
          ? o.confirmedAt.toISOString()
          : null,
    handledBy: o.handledBy,
    needsReview: Boolean(o.needsReview),
    items: (o.items ?? []).map((item: any) => ({
      id: String(item.id),
      menuItemId: String(item.menuItemId),
      displayNumber: item.displayNumber ?? null,
      itemNameSnapshot: String(item.itemNameSnapshot),
      unitPriceRupiah: Number(item.unitPriceRupiah),
      quantity: Number(item.quantity),
      modifierNotes: item.modifierNotes ? String(item.modifierNotes) : null,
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
