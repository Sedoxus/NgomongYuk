import { Injectable, ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KitchenEventsService } from './kitchen-events.service';
import type { KitchenOrder, OrderStatus } from '@ngomongyuk/contracts';
import { assertTransition } from '../order/order-state-machine';
import { ORDER_SUMMARY_INCLUDE, mapOrderToSummary, type OrderWithItemsForSummary } from '../order/order.mapper';

export function mapOrderToKitchenOrder(order: OrderWithItemsForSummary): KitchenOrder {
  const summary = mapOrderToSummary(order);
  return {
    ...summary,
    createdAt: order.createdAt ? order.createdAt.toISOString() : new Date().toISOString(),
    confirmedAt: order.confirmedAt ? order.confirmedAt.toISOString() : null,
    needsReview: false,
    items: summary.items.map((item) => {
      const dbItem = order.orderItems?.find((oi) => oi.id === item.id);
      return {
        ...item,
        displayNumber: dbItem?.menuItem?.displayNumber ?? null,
      };
    }),
  };
}

@Injectable()
export class KitchenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: KitchenEventsService,
  ) {}

  async findActiveOrders(): Promise<KitchenOrder[]> {
    const orders = await this.prisma.order.findMany({
      where: { status: { in: ['submitted', 'preparing', 'ready'] } },
      orderBy: { createdAt: 'asc' },
      include: ORDER_SUMMARY_INCLUDE,
    });
    return orders.map(mapOrderToKitchenOrder);
  }

  async updateStatus(id: string, status: OrderStatus, version: number): Promise<KitchenOrder> {
    const existing = await this.prisma.order.findUnique({
      where: { id },
    });

    if (!existing) {
      throw new NotFoundException(`Order ${id} not found`);
    }

    if (existing.version !== version) {
      throw new ConflictException(`Order version mismatch (expected ${version}, got ${existing.version})`);
    }

    assertTransition(existing.status, status);

    const updated = await this.prisma.order.update({
      where: { id, version },
      data: {
        status,
        version: { increment: 1 },
      },
      include: ORDER_SUMMARY_INCLUDE,
    });

    const kitchenOrder = mapOrderToKitchenOrder(updated);
    this.events.emitOrderUpdated(kitchenOrder);
    return kitchenOrder;
  }
}
