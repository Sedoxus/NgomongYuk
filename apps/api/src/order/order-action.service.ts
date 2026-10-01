import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { AddItemsInput, OrderSummary } from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from '../session/session.service';
import { mapOrderToSummary, ORDER_SUMMARY_INCLUDE } from './order.mapper';
import { Prisma } from 'generated/prisma/client';
import { OrderQueryService } from './order-query.service';

type OrderActionContext = {
  sessionId: string;
};

@Injectable()
export class OrderActionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly orderQuery: OrderQueryService,
  ) {}
  private async findSummaryByRequestId(requestId: string): Promise<OrderSummary | null> {
    const action = await this.prisma.orderAction.findUnique({
      where: { requestId },
      include: { order: { include: ORDER_SUMMARY_INCLUDE } },
    });
    return action ? mapOrderToSummary(action.order) : null;
  }
  private async syncSessionAfterAdd(
    context: OrderActionContext,
    summary: OrderSummary,
    requestId: string,
  ): Promise<void> {
    await this.sessions.patch(context.sessionId, {
      order_id: summary.id,
      phase: 'collecting',
      draft_version: summary.version,
      last_processed_request_id: requestId,
    });
  }

  async addItems(context: OrderActionContext, input: AddItemsInput): Promise<OrderSummary> {
    try {
      const summary = await this.prisma.$transaction(async (tx) => {
        const existingAction = await tx.orderAction.findUnique({
          where: { requestId: input.requestId },
          include: {
            order: { include: ORDER_SUMMARY_INCLUDE },
          },
        });
        // return order if existing action
        if (existingAction) {
          if (existingAction.order.sessionId !== context.sessionId) {
            throw new ConflictException('requestId is already used by another session');
          }
          return mapOrderToSummary(existingAction.order);
        }

        // validate menus
        const uniqueMenuItemIds = [...new Set(input.items.map((item) => item.menuItemId))];

        const menuItems = await tx.menuItem.findMany({
          where: {
            id: { in: uniqueMenuItemIds },
            isAvailable: true,
          },
          select: {
            id: true,
            name: true,
            priceRupiah: true,
          },
        });
        if (menuItems.length !== uniqueMenuItemIds.length) {
          throw new BadRequestException('One or more menu items are unavailable');
        }

        const order = await tx.order.upsert({
          where: { sessionId: context.sessionId },
          update: {},
          create: { sessionId: context.sessionId },
        });

        if (order.status !== 'draft') {
          throw new ConflictException('Only draft orders can modified');
        }
        const menuItemsById = new Map(menuItems.map((menuItem) => [menuItem.id, menuItem]));
        const mergedItems = new Map<
          string,
          { menuItemId: string; modifierNotes: string | null; quantity: number }
        >();
        // input items nya kita samain dlu
        for (const item of input.items) {
          const modifierNotes = item.modifierNotes ?? null;
          const key = `${item.menuItemId}::${modifierNotes ?? ''}`;
          const existing = mergedItems.get(key);
          if (existing) {
            existing.quantity += item.quantity;
          } else {
            mergedItems.set(key, {
              menuItemId: item.menuItemId,
              modifierNotes: modifierNotes,
              quantity: item.quantity,
            });
          }
        }
        // existing Items dari order kita buat map buat samain nanti
        const existingItems = await tx.orderItem.findMany({
          where: { orderId: order.id },
        });
        const existingItemByKey = new Map(
          existingItems.map((item) => [`${item.menuItemId}::${item.modifierNotes ?? ''}`, item]),
        );

        for (const [key, merged] of mergedItems) {
          const menuItem = menuItemsById.get(merged.menuItemId)!;
          const unitPrice = menuItem.priceRupiah;
          const existing = existingItemByKey.get(key);
          if (existing) {
            const nextQuantity = existing.quantity + merged.quantity;
            await tx.orderItem.update({
              where: { id: existing.id },
              data: {
                quantity: nextQuantity,
                lineTotalRupiah: existing.unitPriceRupiah * BigInt(nextQuantity),
              },
            });
          } else {
            await tx.orderItem.create({
              data: {
                orderId: order.id,
                menuItemId: merged.menuItemId,
                itemNameSnapshot: menuItem.name,
                unitPriceRupiah: unitPrice,
                quantity: merged.quantity,
                modifierNotes: merged.modifierNotes,
                lineTotalRupiah: unitPrice * BigInt(merged.quantity),
              },
            });
          }
        }
        //update order + version
        const itemAfterUpdate = await tx.orderItem.findMany({
          where: { orderId: order.id },
        });
        const totalAmountRupiah = itemAfterUpdate.reduce(
          (sum, item) => sum + item.lineTotalRupiah,
          0n, //bigint value
        );
        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: {
            totalAmountRupiah,
            version: { increment: 1 },
          },
          include: ORDER_SUMMARY_INCLUDE,
        });
        await tx.orderAction.create({
          data: {
            orderId: order.id,
            requestId: input.requestId,
            actionType: 'add_items',
            payload: {
              items: input.items,
            },
          },
        });
        return mapOrderToSummary(updatedOrder);
      });
      await this.syncSessionAfterAdd(context, summary, input.requestId);

      return summary;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const recovered = await this.findSummaryByRequestId(input.requestId);
        if (recovered) {
          if (recovered.sessionId !== context.sessionId)
            throw new ConflictException('requestId is already used by another session');

          await this.syncSessionAfterAdd(context, recovered, input.requestId);
          return recovered;
        }
      }
      throw error;
    }
  }
}
