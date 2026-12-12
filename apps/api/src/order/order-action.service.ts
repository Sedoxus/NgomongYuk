import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AddItemsInput,
  type AssistantPhase,
  ConfirmOrderInput,
  type OrderStatus,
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
import { assertTransition } from './order-state-machine';
import { OrderRevalidationError } from './order.errors';

type OrderActionContext = {
  sessionId: string;
};
type TransactionClient = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];
const TX_OPTIONS = { timeout: 15000, maxWait: 10000 } as const;

/**
 * Maps a persisted order status to the public assistant phase. Used when
 * recovering a replayed mutation so the Redis phase mirrors the real order
 * status (e.g. a replayed confirm must land on 'submitted', not 'collecting').
 */
const ORDER_STATUS_TO_PHASE: Record<OrderStatus, AssistantPhase> = {
  draft: 'collecting',
  awaiting_confirmation: 'awaiting_confirmation',
  submitted: 'submitted',
  preparing: 'submitted',
  ready: 'submitted',
  completed: 'submitted',
  cancelled: 'cancelled',
  expired: 'cancelled',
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
        // Recovery can replay ANY mutation (incl. confirm). Derive the phase
        // from the recovered order status instead of forcing 'collecting',
        // otherwise a replayed confirm would wrongly reset the session to
        // collecting while the order is already submitted.
        await this.sessions.patch(context.sessionId, {
          order_id: recovered.id,
          phase: ORDER_STATUS_TO_PHASE[recovered.status],
          draft_version: recovered.version,
          last_processed_request_id: requestId,
        });
        return recovered;
      }
    }
    throw error;
  }

  private async generateOrderNumber(tx: TransactionClient, when: Date): Promise<string> {
    const startOfDay = new Date(
      Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate()),
    );
    const startOfNextDay = new Date(startOfDay);
    startOfNextDay.setUTCDate(startOfNextDay.getUTCDate() + 1);

    const countToday = await tx.order.count({
      where: { confirmedAt: { gte: startOfDay, lt: startOfNextDay } },
    });
    const yyyy = when.getUTCFullYear();
    const mm = String(when.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(when.getUTCDate()).padStart(2, '0');
    const sequence = String(countToday + 1).padStart(4, '0');
    return `${yyyy}-${mm}-${dd}-${sequence}`;
  }
  private async walkBackToDraft(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order || order.status !== 'awaiting_confirmation') {
      return; // sudah berubah; tidak ada yang perlu dilakukan.
    }
    assertTransition(order.status, 'draft');
    const updated = await this.prisma.order.update({
      where: { id: orderId },
      data: { status: 'draft', version: { increment: 1 } },
    });
    // Selaraskan Redis agar phase ikut turun ke collecting.
    await this.sessions.patch(order.sessionId, {
      phase: 'collecting',
      draft_version: updated.version,
    });
  }

  /**
   * Buka kembali order yang sudah menunggu konfirmasi supaya bisa diubah lagi.
   *
   * Pelanggan paling sering menyadari kesalahan justru saat membaca ringkasan.
   * Tanpa ini satu-satunya jalan keluar adalah membatalkan seluruh pesanan.
   * Aman dipanggil berulang: kalau statusnya bukan awaiting_confirmation,
   * tidak ada yang dikerjakan.
   */
  async reopenForEditing(orderId: string): Promise<void> {
    await this.walkBackToDraft(orderId);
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

          // findUnique lalu create, bukan upsert: upsert memakan 3 query walau
          // order sudah ada, dan itu terasa di jalur Mumbai (~200 ms per query).
          const order =
            (await tx.order.findUnique({ where: { sessionId: context.sessionId } })) ??
            (await tx.order.create({ data: { sessionId: context.sessionId } }));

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

          // Total dihitung dari baris yang sudah dibaca di atas plus perubahan di
          // sini, jadi tidak perlu membaca ulang semua baris setelah ditulis.
          const lineTotals = new Map(existingItems.map((item) => [item.id, item.lineTotalRupiah]));
          for (const [key, merged] of mergedItems) {
            const menuItem = menuItemsById.get(merged.menuItemId)!;
            const unitPrice = menuItem.priceRupiah;
            const existing = existingItemByKey.get(key);
            if (existing) {
              const nextQuantity = existing.quantity + merged.quantity;
              const lineTotalRupiah = existing.unitPriceRupiah * BigInt(nextQuantity);
              await tx.orderItem.update({
                where: { id: existing.id },
                data: { quantity: nextQuantity, lineTotalRupiah },
              });
              lineTotals.set(existing.id, lineTotalRupiah);
            } else {
              const created = await tx.orderItem.create({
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
              lineTotals.set(created.id, created.lineTotalRupiah);
            }
          }
          //update order + version
          const totalAmountRupiah = [...lineTotals.values()].reduce(
            (sum, lineTotal) => sum + lineTotal,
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
      }, TX_OPTIONS);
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
      }, TX_OPTIONS);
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
      }, TX_OPTIONS);
      await this.syncSessionAfterMutation(context, summary, input.requestId);
      return summary;
    } catch (error) {
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  async prepareSummary(context: OrderActionContext): Promise<OrderSummary> {
    const summary = await this.prisma.$transaction(async (tx) => {
      // load order
      const order = await tx.order.findUnique({
        where: {
          sessionId: context.sessionId,
        },
        include: ORDER_SUMMARY_INCLUDE,
      });
      if (!order) {
        throw new NotFoundException('No order for this session');
      }
      // idempotent
      if (order.status === 'awaiting_confirmation') {
        return mapOrderToSummary(order);
      }

      if (order.orderItems.length === 0) {
        throw new BadRequestException('Cannot confirm an empty order');
      }

      //check move
      assertTransition(order.status, 'awaiting_confirmation');
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'awaiting_confirmation',
          version: { increment: 1 },
        },
        include: ORDER_SUMMARY_INCLUDE,
      });
      return mapOrderToSummary(updatedOrder);
    }, TX_OPTIONS);
    // patch redis phase
    await this.sessions.patch(context.sessionId, {
      phase: 'awaiting_confirmation',
      draft_version: summary.version,
    });
    return summary;
  }

  async cancelOrder(context: OrderActionContext): Promise<OrderSummary> {
    const summary = await this.prisma.$transaction(async (tx) => {
      // load order
      const order = await tx.order.findUnique({
        where: { sessionId: context.sessionId },
        include: ORDER_SUMMARY_INCLUDE,
      });
      if (!order) throw new NotFoundException('No order for this session');
      // idempotent / retry
      if (order.status === 'cancelled') {
        return mapOrderToSummary(order);
      }
      // check move
      assertTransition(order.status, 'cancelled');

      // update satus
      const updatedOrder = await tx.order.update({
        where: { id: order.id },
        data: {
          status: 'cancelled',
          version: { increment: 1 },
        },
        include: ORDER_SUMMARY_INCLUDE,
      });
      return mapOrderToSummary(updatedOrder);
    }, TX_OPTIONS);
    await this.sessions.patch(context.sessionId, {
      draft_version: summary.version,
      phase: 'cancelled',
    });
    return summary;
  }

  async confirmOrder(context: OrderActionContext, input: ConfirmOrderInput): Promise<OrderSummary> {
    try {
      // The daily order number is derived from count+1, so two orders confirmed
      // at the same instant can mint the same number and collide on the unique
      // column. We retry a bounded number of times; each attempt recomputes the
      // count, so a loser simply picks the next sequence.
      const summary = await this.runConfirmWithRetry(context, input);
      await this.sessions.patch(context.sessionId, {
        phase: 'submitted',
        draft_version: summary.version,
        last_processed_request_id: input.requestId,
      });
      return summary;
    } catch (error) {
      if (error instanceof OrderRevalidationError) {
        await this.walkBackToDraft(error.orderId);
        throw new ConflictException(
          'Menu availability or price changed; order returned to draft for re-approval',
        );
      }
      return this.recoverFromDuplicate(error, context, input.requestId);
    }
  }

  /**
   * Runs the confirm transaction, retrying only when the collision is on the
   * generated order_number. A collision on request_id is a genuine duplicate
   * and is re-thrown so the caller's recovery path can return the existing
   * result. Serializable isolation stops two concurrent confirms from both
   * reading `awaiting_confirmation` and double-submitting.
   */
  private async runConfirmWithRetry(
    context: OrderActionContext,
    input: ConfirmOrderInput,
    maxAttempts = 5,
  ): Promise<OrderSummary> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await this.prisma.$transaction(
          async (tx) => {
            // idempotency: a replayed requestId returns the existing result.
            const existingAction = await this.findExistingActionSummary(
              tx,
              input.requestId,
              context.sessionId,
            );
            if (existingAction) {
              return existingAction;
            }

            const order = await tx.order.findUnique({
              where: { sessionId: context.sessionId },
              include: { orderItems: { include: { menuItem: true } } },
            });

            if (!order) {
              throw new NotFoundException('No order for this session');
            }
            if (order.status !== 'awaiting_confirmation') {
              throw new ConflictException('Order is not awaiting confirmation');
            }
            if (order.orderItems.length === 0) {
              throw new BadRequestException('Cannot confirm an empty order');
            }

            // revalidate: menu still available & snapshot price still matches?
            const priceChanged = order.orderItems.some(
              (item) =>
                item.unitPriceRupiah !== item.menuItem.priceRupiah || !item.menuItem.isAvailable,
            );
            if (priceChanged) {
              throw new OrderRevalidationError(order.id);
            }

            assertTransition(order.status, 'submitted');

            const confirmedAt = new Date();
            const orderNumber = await this.generateOrderNumber(tx, confirmedAt);

            const updatedOrder = await tx.order.update({
              where: { id: order.id },
              data: {
                status: 'submitted',
                orderNumber,
                confirmedAt,
                confirmedVia: 'voice',
                version: { increment: 1 },
              },
              include: ORDER_SUMMARY_INCLUDE,
            });

            await tx.orderAction.create({
              data: {
                actionType: 'confirm_order',
                requestId: input.requestId,
                orderId: order.id,
                payload: {},
              },
            });

            return mapOrderToSummary(updatedOrder);
          },
          {
            timeout: 15000,
            maxWait: 10000,
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          },
        );
      } catch (error) {
        // Retry only an order_number collision, and only while attempts remain.
        if (isUniqueConstraintOn(error, 'order_number') && attempt < maxAttempts) {
          continue;
        }
        throw error;
      }
    }
  }
}

/** True when `error` is a Prisma P2002 unique violation on the given column. */
function isUniqueConstraintOn(error: unknown, column: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = error.meta?.target;
  if (Array.isArray(target)) {
    return target.includes(column);
  }
  return typeof target === 'string' && target.includes(column);
}
