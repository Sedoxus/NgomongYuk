import type { OrderSummary } from '@ngomongyuk/contracts';
import { Prisma } from '../../generated/prisma/client';

export const ORDER_SUMMARY_INCLUDE = {
  orderItems: {
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    include: { menuItem: { select: { displayNumber: true } } },
  },
} satisfies Prisma.OrderInclude;

export type OrderWithItemsForSummary = Prisma.OrderGetPayload<{
  include: typeof ORDER_SUMMARY_INCLUDE;
}>;

export function mapOrderToSummary(order: OrderWithItemsForSummary): OrderSummary {
  const items = [...order.orderItems]
    .sort((left, right) => {
      const timeDifference = left.createdAt.getTime() - right.createdAt.getTime();
      if (timeDifference !== 0) {
        return timeDifference;
      }

      if (left.id === right.id) {
        return 0;
      }
      return left.id < right.id ? -1 : 1;
    })
    .map((item) => ({
      id: item.id,
      menuItemId: item.menuItemId,
      itemNameSnapshot: item.itemNameSnapshot,
      unitPriceRupiah: Number(item.unitPriceRupiah),
      quantity: item.quantity,
      modifierNotes: item.modifierNotes,
      lineTotalRupiah: Number(item.lineTotalRupiah),
    }));

  return {
    id: order.id,
    sessionId: order.sessionId,
    orderNumber: order.orderNumber,
    status: order.status,
    totalAmountRupiah: Number(order.totalAmountRupiah),
    version: order.version,
    confirmedVia: order.confirmedVia,
    items,
  };
}
