import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AddItemsInput,
  OrderSummary,
  RemoveItemInput,
  UpdateNoteInput,
  UpdateQuantityInput,
} from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { SessionService } from '../session/session.service';
import { mapOrderToSummary, ORDER_SUMMARY_INCLUDE } from './order.mapper';
import { Prisma } from 'generated/prisma/client';
import { OrderQueryService } from './order-query.service';

type OrderActionContext = {
  sessionId: string;
};
type TransactionClient = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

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
  private async syncSessionAfterMutation(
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
  private async findExistingActionSummary(
    tx: TransactionClient,
    requestId: string,
    sessionId: string,
  ): Promise<OrderSummary | null> {
    const existingAction = await tx.orderAction.findUnique({
      where: { requestId },
      include: { order: { include: ORDER_SUMMARY_INCLUDE } },
    });
    if (!existingAction) {
      return null;
    }
    if (existingAction.order.sessionId !== sessionId) {
      throw new ConflictException('requestId is already used by another session');
    }
    return mapOrderToSummary(existingAction.order);
  }
  private async loadDraftOrderItem(tx: TransactionClient, sessionId: string, orderItemId: string) {
    // ambil + guard order draft
    const order = await tx.order.findUnique({
      where: { sessionId },
    });
    if (!order) {
      throw new NotFoundException('No order for this session');
    }
    if (order.status !== 'draft') {
      throw new ConflictException('Only draft orders can be modified');
    }
    // cari item target & pastikan punya order ini
    const item = await tx.orderItem.findUnique({
      where: { id: orderItemId },
    });
    if (!item || item.orderId !== order.id) {
      throw new NotFoundException('Order item not found in this order');
    }
    return { order, item };
  }

  async addItems(context: OrderActionContext, input: AddItemsInput): Promise<OrderSummary> {
    try {
      const summary = await this.prisma.$transaction(
        async (tx) => {
          const existingAction = await this.findExistingActionSummary(
            tx,
            input.requestId,
            context.sessionId,
          );
          if (existingAction) {
            return existingAction;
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
            throw new ConflictException('Only draft orders can be modified');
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
        },
        {
          timeout: 15000,
          maxWait: 1000,
        },
      );
      await this.syncSessionAfterMutation(context, summary, input.requestId);

      return summary;
    } catch (error) {
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  async removeItem(context: OrderActionContext, input: RemoveItemInput): Promise<OrderSummary> {
    try {
      const summary = await this.prisma.$transaction(async (tx) => {
        //  idempotency
        const existingAction = await this.findExistingActionSummary(
          tx,
          input.requestId,
          context.sessionId,
        );
        if (existingAction) {
          return existingAction;
        }

        const { order, item } = await this.loadDraftOrderItem(
          tx,
          context.sessionId,
          input.orderItemId,
        );

        // hapus item
        await tx.orderItem.delete({
          where: { id: item.id },
        });
        // recompute total + increment version
        const itemsAfterRemove = await tx.orderItem.findMany({
          where: { orderId: order.id },
        });
        const totalAmountRupiah = itemsAfterRemove.reduce(
          (sum, cur) => sum + cur.lineTotalRupiah,
          0n,
        );
        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: {
            totalAmountRupiah,
            version: { increment: 1 },
          },
          include: ORDER_SUMMARY_INCLUDE,
        });
        // insert orderactions (type 'remove_item')
        await tx.orderAction.create({
          data: {
            orderId: order.id,
            requestId: input.requestId,
            actionType: 'remove_item',
            payload: {
              orderItemId: input.orderItemId,
            },
          },
        });
        return mapOrderToSummary(updatedOrder);
      });
      await this.syncSessionAfterMutation(context, summary, input.requestId);
      return summary;
    } catch (error) {
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  async updateQuantity(
    context: OrderActionContext,
    input: UpdateQuantityInput,
  ): Promise<OrderSummary> {
    try {
      const summary = await this.prisma.$transaction(async (tx) => {
        //  idempotency
        const existingAction = await this.findExistingActionSummary(
          tx,
          input.requestId,
          context.sessionId,
        );
        if (existingAction) {
          return existingAction;
        }
        const { order, item } = await this.loadDraftOrderItem(
          tx,
          context.sessionId,
          input.orderItemId,
        );
        // set quantity + hitung ulang line total
        const nextQuantity = input.quantity;
        const lineTotalRupiah = item.unitPriceRupiah * BigInt(nextQuantity);
        await tx.orderItem.update({
          where: { id: item.id }, // udah di cek di atas jadi ga perlu validasi order id yg sama
          data: {
            quantity: nextQuantity,
            lineTotalRupiah,
          },
        });
        // recompute total order + increment version
        const itemAfterUpdate = await tx.orderItem.findMany({ where: { orderId: order.id } });
        const totalAmountRupiah = itemAfterUpdate.reduce(
          (sum, cur) => sum + cur.lineTotalRupiah,
          0n,
        );
        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: { totalAmountRupiah, version: { increment: 1 } },
          include: ORDER_SUMMARY_INCLUDE,
        });
        await tx.orderAction.create({
          data: {
            requestId: input.requestId,
            orderId: order.id,
            actionType: 'update_quantity',
            payload: {
              orderItemId: input.orderItemId,
              quantity: input.quantity,
            },
          },
        });

        return mapOrderToSummary(updatedOrder);
      });
      await this.syncSessionAfterMutation(context, summary, input.requestId);
      return summary;
    } catch (error) {
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  async updateNote(context: OrderActionContext, input: UpdateNoteInput) {
    try {
      const summary = await this.prisma.$transaction(async (tx) => {
        //  idempotency
        const existingAction = await this.findExistingActionSummary(
          tx,
          input.requestId,
          context.sessionId,
        );
        if (existingAction) {
          return existingAction;
        }

        const { order, item } = await this.loadDraftOrderItem(
          tx,
          context.sessionId,
          input.orderItemId,
        );
        // update note
        await tx.orderItem.update({
          where: { id: item.id },
          data: {
            modifierNotes: input.modifierNotes,
          },
        });

        // increment version *jaga jaga aja sih
        const updatedOrder = await tx.order.update({
          where: { id: order.id },
          data: { version: { increment: 1 } },
          include: ORDER_SUMMARY_INCLUDE,
        });
        await tx.orderAction.create({
          data: {
            orderId: order.id,
            requestId: input.requestId,
            actionType: 'update_note',
            payload: {
              orderItemId: input.orderItemId,
              modifierNotes: input.modifierNotes,
            },
          },
        });
        return mapOrderToSummary(updatedOrder);
      });
      await this.syncSessionAfterMutation(context, summary, input.requestId);
      return summary;
    } catch (error) {
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  private async recoverFromDuplicate(
    error: unknown,
    context: OrderActionContext,
    requestId: string,
  ): Promise<OrderSummary> {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const recovered = await this.findSummaryByRequestId(requestId);
      if (recovered) {
        if (recovered.sessionId !== context.sessionId) {
          throw new ConflictException('requestId is already used by another session');
        }
        await this.syncSessionAfterMutation(context, recovered, requestId);
        return recovered;
      }
    }
    throw error;
  }
}
