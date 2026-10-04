import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type AssistantPhase,
  type AssistantTurnRequest,
  type AssistantTurnResponse,
  type MenuItem,
  type NluPrediction,
  type NluSlot,
  type OrderStatus,
  type OrderSummary,
  type ToolInput,
  type ToolName,
} from '@ngomongyuk/contracts';
import { SessionService } from '../session/session.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import { ToolExecutorService } from './tool-executor.service';
import { NluClientService } from './nlu-client.service';
import type { ToolContext, ToolOutputs } from './tool.types';
import { routeIntent } from './intent-router';
import {
  addedResponse,
  cancellationResponse,
  clarificationResponse,
  confirmationResponse,
  duplicateRequestResponse,
  emptyOrderResponse,
  greetingResponse,
  menuResponse,
  orderResponse,
  repeatResponse,
} from './response-templates';

const MIN_CONFIDENCE = 0.7;
const STATUS_TO_PHASE: Record<OrderStatus, AssistantPhase> = {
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
export class AssistantService {
  constructor(
    private readonly sessions: SessionService,
    private readonly nlu: NluClientService,
    private readonly tools: ToolExecutorService,
    private readonly orders: OrderQueryService,
    private readonly orderActions: OrderActionService,
  ) {}

  async handleTurn(input: AssistantTurnRequest): Promise<AssistantTurnResponse> {
    const savedContext = await this.sessions.get(input.sessionId);
    if (!savedContext) throw new NotFoundException('Session not found');

    const prediction = await this.nlu.predict(input.text, input.sessionId);
    const toolContext: ToolContext = {
      sessionId: input.sessionId,
      turnId: input.turnId,
      requestId: input.requestId,
    };

    if (savedContext.last_processed_request_id === input.requestId) {
      return {
        turnId: input.turnId,
        prediction,
        executedTool: null,
        phase: savedContext.phase,
        responseText: duplicateRequestResponse(),
        order: await this.orders.findBySessionId(input.sessionId),
        needsClarification: false,
      };
    }

    let responseText = '';
    let executedTool: ToolName | null = null;
    let needsClarification = false;
    let updatedOrder: OrderSummary | null = null;
    let recommendations = savedContext.last_recommendations;
    let lastMentionedItemId = savedContext.last_mentioned_item_id;

    if (prediction.confidence < MIN_CONFIDENCE || prediction.needs_review) {
      responseText = clarificationResponse();
      needsClarification = true;
    } else {
      const route = routeIntent(prediction.intent);
      const menuRef = this.slot(prediction, 'menu_ref');
      if (menuRef && route === 'add_items') {
        const itemId = this.resolveReference(menuRef, savedContext.last_recommendations, lastMentionedItemId);
        const quantity = this.quantity(prediction) ?? 1;
        if (itemId && savedContext.phase === 'collecting') {
          updatedOrder = await this.runTool('add_items', {
            requestId: input.requestId,
            items: [{ menuItemId: itemId, quantity }],
          }, toolContext);
          executedTool = 'add_items';
          lastMentionedItemId = itemId;
          responseText = addedResponse(updatedOrder);
        } else {
          responseText = clarificationResponse();
          needsClarification = true;
        }
      } else {
        const result = await this.handleRoute(
          route,
          input,
          prediction,
          savedContext,
          toolContext,
          (items) => {
            recommendations = items.map((item, index) => ({
              rank: index + 1,
              menu_item_id: item.id,
              name: item.name,
            }));
            lastMentionedItemId = items[0]?.id ?? null;
          },
        );
        responseText = result.responseText;
        executedTool = result.executedTool;
        needsClarification = result.needsClarification;
        updatedOrder = result.order;
        if (result.lastMentionedItemId !== undefined) {
          lastMentionedItemId = result.lastMentionedItemId;
        }
      }
    }

    const currentOrder = updatedOrder ?? (await this.orders.findBySessionId(input.sessionId));
    const phase = currentOrder ? STATUS_TO_PHASE[currentOrder.status] : savedContext.phase;
    await this.sessions.patch(input.sessionId, {
      order_id: currentOrder?.id ?? savedContext.order_id,
      phase,
      draft_version: currentOrder?.version ?? savedContext.draft_version,
      last_recommendations: recommendations,
      last_mentioned_item_id: lastMentionedItemId,
      last_processed_request_id: input.requestId,
      recent_turns: [
        ...savedContext.recent_turns,
        { speaker: 'customer', text: input.text },
        { speaker: 'assistant', text: responseText },
      ],
    });

    return {
      turnId: input.turnId,
      prediction,
      executedTool,
      phase,
      responseText,
      order: currentOrder,
      needsClarification,
    };
  }

  private async handleRoute(
    route: ReturnType<typeof routeIntent>,
    input: AssistantTurnRequest,
    prediction: NluPrediction,
    context: Awaited<ReturnType<SessionService['get']>> & {},
    toolContext: ToolContext,
    rememberRecommendations: (items: MenuItem[]) => void,
  ): Promise<{
    responseText: string;
    executedTool: ToolName | null;
    needsClarification: boolean;
    order: OrderSummary | null;
    lastMentionedItemId?: string | null;
  }> {
    switch (route) {
      case 'greeting':
        return this.result(greetingResponse());
      case 'repeat':
        return this.result(
          repeatResponse([...context.recent_turns].reverse().find((turn) => turn.speaker === 'assistant')?.text),
        );
      case 'clarify':
        return this.result(clarificationResponse(), null, true);
      case 'read_menu':
      case 'recommendation': {
        const menuSlot = this.slot(prediction, 'menu');
        const numberSlot = this.slot(prediction, 'menu_number');
        const tasteSlot = this.slot(prediction, 'variant');
        let items: MenuItem[];
        if (route === 'recommendation' && tasteSlot && typeof tasteSlot.value === 'string') {
          items = await this.runTool('search_menu', { taste: tasteSlot.value }, toolContext);
          this.remember(items, rememberRecommendations);
          return this.result(menuResponse(items), 'search_menu');
        }
        if (input.text.toLocaleLowerCase('id').includes('promo')) {
          items = await this.runTool('get_specials', {}, toolContext);
        } else if (numberSlot?.display_number !== null && numberSlot?.display_number !== undefined) {
          items = await this.runTool('search_menu', {}, toolContext);
          items = items.filter((item) => item.displayNumber === numberSlot.display_number);
        } else if (menuSlot) {
          items = await this.runTool(
            'search_menu',
            { query: String(menuSlot.value) },
            toolContext,
          );
        } else {
          items = await this.runTool('search_menu', {}, toolContext);
        }
        this.remember(items, rememberRecommendations);
        return this.result(menuResponse(items), input.text.toLocaleLowerCase('id').includes('promo') ? 'get_specials' : 'search_menu');
      }
      case 'add_items': {
        if (context.phase !== 'collecting') return this.result(clarificationResponse(), null, true);
        const menuSlot = this.slot(prediction, 'menu') ?? this.slot(prediction, 'menu_number');
        const item = menuSlot ? await this.resolveMenuItem(menuSlot, toolContext) : null;
        if (!item) return this.result(clarificationResponse(), null, true);
        const quantity = this.quantity(prediction) ?? 1;
        const note = this.slot(prediction, 'variant');
        const request: ToolInput<'add_items'> = {
          requestId: input.requestId,
          items: [{
            menuItemId: item.id,
            quantity,
            ...(note && typeof note.value === 'string' ? { modifierNotes: note.value } : {}),
          }],
        };
        const order = await this.runTool('add_items', request, toolContext);
        return { ...this.result(addedResponse(order), 'add_items', false, order), lastMentionedItemId: item.id };
      }
      case 'remove_item':
      case 'update_quantity':
      case 'update_note': {
        if (context.phase !== 'collecting') return this.result(clarificationResponse(), null, true);
        const menuSlot = this.slot(prediction, 'menu') ?? this.slot(prediction, 'menu_number');
        const menuItem = menuSlot ? await this.resolveMenuItem(menuSlot, toolContext) : null;
        const order = await this.orders.findBySessionId(input.sessionId);
        const matches = order?.items.filter((item) => item.menuItemId === menuItem?.id) ?? [];
        if (matches.length !== 1) return this.result(clarificationResponse(), null, true);
        const orderItemId = matches[0].id;
        if (route === 'remove_item') {
          const updated = await this.runTool('remove_item', { requestId: input.requestId, orderItemId }, toolContext);
          return this.result(`Sudah dihapus. ${orderResponse(updated)}`, 'remove_item', false, updated);
        }
        if (route === 'update_quantity') {
          const quantity = this.quantity(prediction);
          if (!quantity) return this.result(clarificationResponse(), null, true);
          const updated = await this.runTool('update_quantity', { requestId: input.requestId, orderItemId, quantity }, toolContext);
          return this.result(`Jumlah pesanan sudah diperbarui. ${orderResponse(updated)}`, 'update_quantity', false, updated);
        }
        const note = this.slot(prediction, 'variant');
        if (!note || typeof note.value !== 'string') return this.result(clarificationResponse(), null, true);
        const updated = await this.runTool('update_note', {
          requestId: input.requestId,
          orderItemId,
          modifierNotes: note.value,
        }, toolContext);
        return this.result(`Catatan pesanan sudah diperbarui. ${orderResponse(updated)}`, 'update_note', false, updated);
      }
      case 'prepare_summary': {
        const summary = await this.runTool('get_order_summary', {}, toolContext);
        if (!summary) return this.result(emptyOrderResponse(), 'get_order_summary');
        const order = summary.status === 'draft'
          ? await this.orderActions.prepareSummary({ sessionId: input.sessionId })
          : summary;
        const responseText = order.status === 'awaiting_confirmation'
          ? `${orderResponse(order)}\nKalau sudah benar, bilang “iya, kirim”.`
          : orderResponse(order);
        return this.result(responseText, 'get_order_summary', false, order);
      }
      case 'confirm_order': {
        if (context.phase !== 'awaiting_confirmation') return this.result(clarificationResponse(), null, true);
        const order = await this.runTool('confirm_order', { requestId: input.requestId }, toolContext);
        return this.result(confirmationResponse(order), 'confirm_order', false, order);
      }
      case 'cancel_order': {
        const existing = await this.orders.findBySessionId(input.sessionId);
        if (!existing) return this.result(emptyOrderResponse());
        const order = await this.orderActions.cancelOrder({ sessionId: input.sessionId });
        return this.result(cancellationResponse(), null, false, order);
      }
    }
  }

  private result(
    responseText: string,
    executedTool: ToolName | null = null,
    needsClarification = false,
    order: OrderSummary | null = null,
  ) {
    return { responseText, executedTool, needsClarification, order };
  }

  private async resolveMenuItem(slot: NluSlot, context: ToolContext): Promise<MenuItem | null> {
    const items = await this.runTool(
      'search_menu',
      slot.menu_item_id || slot.display_number !== null ? {} : { query: String(slot.value) },
      context,
    );
    if (slot.menu_item_id) return items.find((item) => item.id === slot.menu_item_id) ?? null;
    if (slot.display_number !== null) {
      return items.find((item) => item.displayNumber === slot.display_number) ?? null;
    }
    const value = String(slot.value).toLocaleLowerCase('id').trim();
    const exact = items.filter((item) =>
      [item.name, ...item.aliases].some((name) => name.toLocaleLowerCase('id').trim() === value),
    );
    return exact.length === 1 ? exact[0] : null;
  }

  private resolveReference(
    slot: NluSlot,
    recommendations: { rank: number; menu_item_id: string; name: string }[],
    lastItemId: string | null,
  ): string | null {
    const value = String(slot.value).toLocaleLowerCase('id');
    if (value === 'previous' || value === 'last') {
      return recommendations.at(-1)?.menu_item_id ?? lastItemId;
    }
    const ordinal: Record<string, number> = { first: 1, second: 2, third: 3 };
    const rank = ordinal[value] ?? Number(value);
    return recommendations.find((item) => item.rank === rank)?.menu_item_id ?? null;
  }

  private slot(prediction: NluPrediction, type: NluSlot['type']): NluSlot | undefined {
    return prediction.slots.find((slot) => slot.type === type);
  }

  private quantity(prediction: NluPrediction): number | undefined {
    const value = this.slot(prediction, 'quantity')?.value;
    if (typeof value === 'number') return value;
    if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value);
    return undefined;
  }

  private remember(items: MenuItem[], remember: (items: MenuItem[]) => void): void {
    remember(items.slice(0, 5));
  }

  private async runTool<Name extends ToolName>(
    name: Name,
    input: ToolInput<Name>,
    context: ToolContext,
  ): Promise<ToolOutputs[Name]> {
    const result = await this.tools.execute(name, input, context);
    return result.data;
  }
}
