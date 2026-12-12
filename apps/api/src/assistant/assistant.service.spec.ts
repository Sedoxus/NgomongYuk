jest.mock('../order/order-action.service', () => ({ OrderActionService: class {} }));
jest.mock('../order/order-query.service', () => ({ OrderQueryService: class {} }));
jest.mock('./tool-executor.service', () => ({ ToolExecutorService: class {} }));

import type {
  AssistantTurnRequest,
  MenuItem,
  NluPrediction,
  OrderSummary,
  RedisSessionContext,
} from '@ngomongyuk/contracts';
import { SessionService } from '../session/session.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import { ToolExecutorService } from './tool-executor.service';
import { NluClientService } from './nlu-client.service';
import { AssistantService } from './assistant.service';

const sessionId = '11111111-1111-4111-8111-111111111111';
const requestId = '22222222-2222-4222-8222-222222222222';
const menuItemId = '33333333-3333-4333-8333-333333333333';
const orderItemId = '44444444-4444-4444-8444-444444444444';
const context = { sessionId, turnId: 'turn-1', requestId };
const menuItem: MenuItem = {
  id: menuItemId,
  categoryId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  displayNumber: 1,
  name: 'Ayam Crispy',
  description: null,
  priceRupiah: 18_000,
  aliases: ['ayam krispi'],
  tags: ['gurih'],
  isSpecial: false,
  isAvailable: true,
  imageUrl: null,
};
const order: OrderSummary = {
  id: '55555555-5555-4555-8555-555555555555',
  sessionId,
  orderNumber: null,
  status: 'draft',
  totalAmountRupiah: 36_000,
  version: 2,
  confirmedVia: null,
  items: [{
    id: orderItemId,
    menuItemId,
    itemNameSnapshot: 'Ayam Crispy',
    unitPriceRupiah: 18_000,
    quantity: 2,
    modifierNotes: null,
    lineTotalRupiah: 36_000,
  }],
};

function makeContext(overrides: Partial<RedisSessionContext> = {}): RedisSessionContext {
  return {
    schema_version: 1,
    order_id: order.id,
    phase: 'collecting',
    last_recommendations: [],
    last_mentioned_item_id: null,
    pending_action: null,
    recent_turns: [],
    last_processed_request_id: null,
    draft_version: 2,
    ...overrides,
  };
}

function makePrediction(
  intent: NluPrediction['intent'],
  slots: NluPrediction['slots'] = [],
  overrides: Partial<NluPrediction> = {},
): NluPrediction {
  return {
    text: 'mau ayam crispy',
    normalized: 'mau ayam crispy',
    tokens: ['mau', 'ayam', 'crispy'],
    intent,
    confidence: 0.9,
    slots,
    tags: ['O', 'B-menu', 'I-menu'],
    needs_review: false,
    engine: 'rules',
    ...overrides,
  };
}

function makeSlot(
  type: NluPrediction['slots'][number]['type'],
  value: string | number,
  extras: Partial<NluPrediction['slots'][number]> = {},
): NluPrediction['slots'][number] {
  return {
    type,
    value,
    score: 1,
    start: 0,
    end: 1,
    menu_item_id: null,
    display_number: null,
    ...extras,
  };
}

function makeRequest(overrides: Partial<AssistantTurnRequest> = {}): AssistantTurnRequest {
  return { sessionId, turnId: 'turn-1', requestId, text: 'mau ayam crispy', ...overrides };
}

function createService(initialContext = makeContext(), initialOrder: OrderSummary | null = order) {
  const getSession = jest.fn().mockResolvedValue(initialContext);
  const patchSession = jest.fn();
  const predict = jest.fn().mockResolvedValue(makePrediction('add_order', [
    makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    makeSlot('quantity', 2),
  ]));
  const execute = jest.fn((name: string): Promise<unknown> => {
    if (name === 'search_menu') {
      return Promise.resolve({ toolName: name, mode: 'read', data: [menuItem] });
    }
    if (name === 'get_order_summary') {
      return Promise.resolve({ toolName: name, mode: 'read', data: initialOrder });
    }
    return Promise.resolve({ toolName: name, mode: 'mutate', data: order });
  });
  const findBySessionId = jest.fn().mockResolvedValue(initialOrder);
  const prepareSummary = jest.fn().mockResolvedValue({ ...order, status: 'awaiting_confirmation' });
  const cancelOrder = jest.fn().mockResolvedValue({ ...order, status: 'cancelled' });
  const service = new AssistantService(
    { get: getSession, patch: patchSession } as unknown as SessionService,
    { predict } as unknown as NluClientService,
    { execute } as unknown as ToolExecutorService,
    { findBySessionId } as unknown as OrderQueryService,
    { prepareSummary, cancelOrder } as unknown as OrderActionService,
  );

  return {
    service,
    getSession,
    patchSession,
    predict,
    execute,
    findBySessionId,
    prepareSummary,
    cancelOrder,
  };
}

describe('AssistantService.handleTurn', () => {
  it('resolves an NLU menu name and adds the requested quantity with the same requestId', async () => {
    const { service, execute } = createService();

    const result = await service.handleTurn(makeRequest());

    expect(execute).toHaveBeenNthCalledWith(1, 'search_menu', {}, context);
    expect(execute).toHaveBeenNthCalledWith(
      2,
      'add_items',
      { requestId, items: [{ menuItemId, quantity: 2 }] },
      context,
    );
    expect(result.order).toEqual(order);
    expect(result.executedTool).toBe('add_items');
    expect(result.responseText).toContain('Mau tambah pesanan lagi?');
  });

  it('adds a menu reference from the previous Redis recommendations', async () => {
    const kit = createService(makeContext({
      last_recommendations: [{ rank: 1, menu_item_id: menuItemId, name: menuItem.name }],
    }));
    kit.predict.mockResolvedValue(makePrediction('add_order', [
      makeSlot('menu_ref', 'first'),
      makeSlot('quantity', 1),
    ]));

    const result = await kit.service.handleTurn(makeRequest({ text: 'yang pertama satu' }));

    expect(kit.execute).toHaveBeenCalledWith(
      'add_items',
      { requestId, items: [{ menuItemId, quantity: 1 }] },
      context,
    );
    expect(kit.execute).not.toHaveBeenCalledWith('search_menu', expect.anything(), context);
    expect(result.executedTool).toBe('add_items');
  });

  it('recommends by taste and stores the ranked items for a later menu reference', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('recommendation', [makeSlot('variant', 'manis')]));

    await kit.service.handleTurn(makeRequest({ text: 'yang manis apa?' }));

    expect(kit.execute).toHaveBeenCalledWith('search_menu', { taste: 'manis' }, context);
    expect(kit.patchSession).toHaveBeenCalledWith(
      sessionId,
      expect.objectContaining({
        last_recommendations: [{ rank: 1, menu_item_id: menuItemId, name: menuItem.name }],
        last_mentioned_item_id: menuItemId,
      }),
    );
  });

  it('routes query_menu to the read-only menu search regardless of the NLU engine label', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction(
      'query_menu',
      [makeSlot('menu', 'Ayam Crispy', { display_number: 1 })],
      { engine: 'model' },
    ));

    await kit.service.handleTurn(makeRequest({ text: 'ada ayam crispy?' }));

    expect(kit.execute).toHaveBeenCalledWith('search_menu', { query: 'Ayam Crispy' }, context);
    expect(kit.execute.mock.calls.some(([name]) => name === 'add_items')).toBe(false);
  });

  it('clarifies an add request without a menu and defaults a missing quantity to one', async () => {
    const missingMenu = createService();
    missingMenu.predict.mockResolvedValue(makePrediction('add_order', []));
    const unclear = await missingMenu.service.handleTurn(makeRequest());
    expect(unclear.needsClarification).toBe(true);
    expect(missingMenu.execute.mock.calls.some(([name]) => name === 'add_items')).toBe(false);

    const defaultQuantity = createService();
    defaultQuantity.predict.mockResolvedValue(makePrediction('add_order', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    ]));
    await defaultQuantity.service.handleTurn(makeRequest());
    expect(defaultQuantity.execute).toHaveBeenCalledWith(
      'add_items',
      { requestId, items: [{ menuItemId, quantity: 1 }] },
      context,
    );
  });

  it('reads the order back on any confirm_order said while still collecting', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('confirm_order', []));

    const result = await kit.service.handleTurn(makeRequest({ text: 'iya' }));

    expect(result.needsClarification).toBe(false);
    expect(kit.execute).toHaveBeenCalledWith('get_order_summary', {}, context);
    expect(kit.prepareSummary).toHaveBeenCalledWith({ sessionId });
    expect(result.phase).toBe('awaiting_confirmation');
  });

  it('reads the order back when the customer is done adding items', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('confirm_order', []));
    kit.prepareSummary.mockResolvedValue({ ...order, status: 'awaiting_confirmation' });

    const result = await kit.service.handleTurn(makeRequest({ text: 'udah itu aja' }));

    expect(kit.execute).toHaveBeenCalledWith('get_order_summary', {}, context);
    expect(kit.prepareSummary).toHaveBeenCalledWith({ sessionId });
    expect(result.phase).toBe('awaiting_confirmation');
    expect(result.responseText).toContain('bilang “iya, kirim”');
    expect(kit.execute).not.toHaveBeenCalledWith('confirm_order', expect.anything(), context);
  });

  it('only confirms when the Redis phase is awaiting confirmation', async () => {
    const awaitingContext = makeContext({ phase: 'awaiting_confirmation' });
    const kit = createService(awaitingContext);
    kit.predict.mockResolvedValue(makePrediction('confirm_order', []));
    kit.findBySessionId.mockResolvedValue({ ...order, status: 'submitted' });

    await kit.service.handleTurn(makeRequest({ text: 'iya' }));

    expect(kit.execute).toHaveBeenCalledWith('confirm_order', { requestId }, context);
  });

  it('prepares confirmation after reading an order summary', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('order_summary', []));
    kit.findBySessionId.mockResolvedValue({ ...order, status: 'awaiting_confirmation' });
    kit.prepareSummary.mockResolvedValue({ ...order, status: 'awaiting_confirmation' });

    const result = await kit.service.handleTurn(makeRequest({ text: 'bacain pesanan' }));

    expect(kit.execute).toHaveBeenCalledWith('get_order_summary', {}, context);
    expect(kit.prepareSummary).toHaveBeenCalledWith({ sessionId });
    expect(result.phase).toBe('awaiting_confirmation');
    expect(result.responseText).toContain('bilang “iya, kirim”');
  });

  it('does not ask to confirm an order that is already submitted', async () => {
    const submitted = { ...order, orderNumber: '2026-10-04-0001', status: 'submitted' as const };
    const kit = createService(makeContext({ phase: 'submitted' }), submitted);
    kit.predict.mockResolvedValue(makePrediction('order_summary', []));

    const result = await kit.service.handleTurn(makeRequest({ text: 'bacain pesanan' }));

    expect(kit.prepareSummary).not.toHaveBeenCalled();
    expect(result.phase).toBe('submitted');
    expect(result.responseText).not.toContain('bilang “iya, kirim”');
  });

  it('clarifies low-confidence or review-needed predictions without calling tools', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('add_order', [], { confidence: 0.4 }));

    const result = await kit.service.handleTurn(makeRequest());

    expect(result.needsClarification).toBe(true);
    expect(kit.execute).not.toHaveBeenCalled();
  });

  it('does not repeat work when the same requestId is retried', async () => {
    const kit = createService(
      makeContext({ last_processed_request_id: requestId }),
    );

    const result = await kit.service.handleTurn(makeRequest());

    expect(result.responseText).toMatch(/sudah diproses/i);
    expect(kit.execute).not.toHaveBeenCalled();
    expect(kit.patchSession).not.toHaveBeenCalled();
  });

  it('serves greeting/repeat locally and keeps ambiguous other read-only', async () => {
    const recent = makeContext({ recent_turns: [{ speaker: 'assistant', text: 'Ini jawaban sebelumnya.' }] });
    const kit = createService(recent);
    kit.predict.mockResolvedValue(makePrediction('repeat', []));

    const repeat = await kit.service.handleTurn(makeRequest({ text: 'ulangi' }));

    expect(repeat.responseText).toBe('Ini jawaban sebelumnya.');
    expect(kit.execute).not.toHaveBeenCalled();
  });

  it('routes cancellation through the order policy service, not the tool allowlist', async () => {
    const kit = createService();
    kit.predict.mockResolvedValue(makePrediction('cancel_order', []));

    await kit.service.handleTurn(makeRequest({ text: 'batalin semua' }));

    expect(kit.cancelOrder).toHaveBeenCalledWith({ sessionId });
    expect(kit.execute).not.toHaveBeenCalled();
  });

  it('routes remove, quantity, and note changes to their single matching order item', async () => {
    const remove = createService();
    remove.predict.mockResolvedValue(makePrediction('remove_item', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    ]));
    await remove.service.handleTurn(makeRequest({ text: 'hapus ayam crispy' }));
    expect(remove.execute).toHaveBeenCalledWith(
      'remove_item', { requestId, orderItemId }, context,
    );

    const quantityUpdate = createService();
    quantityUpdate.predict.mockResolvedValue(makePrediction('update_quantity', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
      makeSlot('quantity', 3),
    ]));
    await quantityUpdate.service.handleTurn(makeRequest({ text: 'jadi tiga ayam crispy' }));
    expect(quantityUpdate.execute).toHaveBeenCalledWith(
      'update_quantity', { requestId, orderItemId, quantity: 3 }, context,
    );

    const noteUpdate = createService();
    noteUpdate.predict.mockResolvedValue(makePrediction('update_note', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
      makeSlot('variant', 'tanpa pedas'),
    ]));
    await noteUpdate.service.handleTurn(makeRequest({ text: 'ayam crispy tanpa pedas' }));
    expect(noteUpdate.execute).toHaveBeenCalledWith(
      'update_note', { requestId, orderItemId, modifierNotes: 'tanpa pedas' }, context,
    );
  });

  it('adds every menu named in one utterance, not just the first', async () => {
    const esTehId = '66666666-6666-4666-8666-666666666666';
    const esTeh: MenuItem = {
      ...menuItem,
      id: esTehId,
      displayNumber: 2,
      name: 'Es Teh Manis',
      aliases: ['es teh'],
      priceRupiah: 6_000,
    };
    const kit = createService();
    kit.execute.mockImplementation((name: string): Promise<unknown> => {
      if (name === 'search_menu') {
        return Promise.resolve({ toolName: name, mode: 'read', data: [menuItem, esTeh] });
      }
      return Promise.resolve({ toolName: name, mode: 'mutate', data: order });
    });
    // "dua ayam crispy pedas sama satu es teh manis"
    kit.predict.mockResolvedValue(makePrediction('add_order', [
      makeSlot('quantity', 2, { start: 0, end: 1 }),
      makeSlot('menu', 'Ayam Crispy', { display_number: 1, start: 1, end: 3 }),
      makeSlot('variant', 'pedas', { start: 3, end: 4 }),
      makeSlot('quantity', 1, { start: 5, end: 6 }),
      makeSlot('menu', 'Es Teh Manis', { display_number: 2, start: 6, end: 9 }),
    ]));

    const result = await kit.service.handleTurn(
      makeRequest({ text: 'dua ayam crispy pedas sama satu es teh manis' }),
    );

    expect(kit.execute).toHaveBeenCalledWith(
      'add_items',
      {
        requestId,
        items: [
          { menuItemId, quantity: 2, modifierNotes: 'pedas' },
          { menuItemId: esTehId, quantity: 1 },
        ],
      },
      context,
    );
    expect(result.needsClarification).toBe(false);
  });

  it('binds a quantity spoken after the menu name to that menu', async () => {
    const kit = createService();
    // "ayam crispy lima"
    kit.predict.mockResolvedValue(makePrediction('add_order', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1, start: 0, end: 2 }),
      makeSlot('quantity', 5, { start: 2, end: 3 }),
    ]));

    await kit.service.handleTurn(makeRequest({ text: 'ayam crispy lima' }));

    expect(kit.execute).toHaveBeenCalledWith(
      'add_items', { requestId, items: [{ menuItemId, quantity: 5 }] }, context,
    );
  });

  it('names the options instead of giving up when one menu has several order lines', async () => {
    const pedasItemId = '77777777-7777-4777-8777-777777777777';
    const duaBaris: OrderSummary = {
      ...order,
      items: [
        order.items[0],
        {
          ...order.items[0],
          id: pedasItemId,
          quantity: 1,
          modifierNotes: 'pedas',
          lineTotalRupiah: 18_000,
        },
      ],
    };
    const kit = createService(makeContext(), duaBaris);
    kit.predict.mockResolvedValue(makePrediction('remove_item', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    ]));

    const result = await kit.service.handleTurn(makeRequest({ text: 'ayam crispy tidak jadi' }));

    expect(result.executedTool).toBeNull();
    expect(result.needsClarification).toBe(true);
    expect(result.responseText).toContain('biasa');
    expect(result.responseText).toContain('pedas');
  });

  it('remembers the question it asked so the next turn can answer it', async () => {
    const pedasItemId = '77777777-7777-4777-8777-777777777777';
    const pedasLine = {
      ...order.items[0],
      id: pedasItemId,
      quantity: 1,
      modifierNotes: 'pedas',
      lineTotalRupiah: 18_000,
    };
    const duaBaris: OrderSummary = { ...order, items: [order.items[0], pedasLine] };

    // Giliran 1: pertanyaannya diajukan dan pilihannya disimpan ke Redis.
    const tanya = createService(makeContext(), duaBaris);
    tanya.predict.mockResolvedValue(makePrediction('remove_item', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    ]));
    await tanya.service.handleTurn(makeRequest({ text: 'ayam crispy tidak jadi' }));

    expect(tanya.patchSession).toHaveBeenCalledWith(
      sessionId,
      expect.objectContaining({
        pending_clarification: {
          route: 'remove_item',
          options: [
            { order_item_id: orderItemId, label: 'biasa' },
            { order_item_id: pedasItemId, label: 'pedas' },
          ],
          quantity: null,
          modifier_notes: null,
        },
      }),
    );

    // Giliran 2: "biasa" bukan menu dan bukan intent, tapi tetap harus mengena.
    const jawab = createService(
      makeContext({
        pending_clarification: {
          route: 'remove_item',
          options: [
            { order_item_id: orderItemId, label: 'biasa' },
            { order_item_id: pedasItemId, label: 'pedas' },
          ],
          quantity: null,
          modifier_notes: null,
        },
      }),
      duaBaris,
    );
    jawab.predict.mockResolvedValue(makePrediction('other', []));

    const result = await jawab.service.handleTurn(
      makeRequest({ text: 'Biasa.', requestId: '88888888-8888-4888-8888-888888888888' }),
    );

    expect(jawab.execute).toHaveBeenCalledWith(
      'remove_item',
      { requestId: '88888888-8888-4888-8888-888888888888', orderItemId },
      { ...context, requestId: '88888888-8888-4888-8888-888888888888' },
    );
    expect(result.needsClarification).toBe(false);
    expect(jawab.patchSession).toHaveBeenCalledWith(
      sessionId,
      expect.objectContaining({ pending_clarification: null }),
    );
  });

  it('leaves the pending question alone when the answer names neither option', async () => {
    const pedasItemId = '77777777-7777-4777-8777-777777777777';
    const kit = createService(
      makeContext({
        pending_clarification: {
          route: 'remove_item',
          options: [
            { order_item_id: orderItemId, label: 'biasa' },
            { order_item_id: pedasItemId, label: 'pedas' },
          ],
          quantity: null,
          modifier_notes: null,
        },
      }),
    );
    kit.predict.mockResolvedValue(makePrediction('add_order', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
      makeSlot('quantity', 2),
    ]));

    await kit.service.handleTurn(makeRequest({ text: 'dua ayam crispy' }));

    expect(kit.execute).toHaveBeenCalledWith(
      'add_items', { requestId, items: [{ menuItemId, quantity: 2 }] }, context,
    );
  });

  it('reopens an order that is awaiting confirmation so it can still be edited', async () => {
    const kit = createService(makeContext({ phase: 'awaiting_confirmation' }));
    const reopenForEditing = jest.fn().mockResolvedValue(undefined);
    (kit.service as unknown as { orderActions: { reopenForEditing: jest.Mock } }).orderActions = {
      reopenForEditing,
    };
    kit.predict.mockResolvedValue(makePrediction('remove_item', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1 }),
    ]));

    const result = await kit.service.handleTurn(makeRequest({ text: 'ayam crispy tidak jadi' }));

    expect(reopenForEditing).toHaveBeenCalledWith(order.id);
    expect(kit.execute).toHaveBeenCalledWith(
      'remove_item', { requestId, orderItemId }, context,
    );
    expect(result.needsClarification).toBe(false);
  });

  it('removes the right line when the spoken variant picks one of them', async () => {
    const pedasItemId = '77777777-7777-4777-8777-777777777777';
    const duaBaris: OrderSummary = {
      ...order,
      items: [
        order.items[0],
        {
          ...order.items[0],
          id: pedasItemId,
          quantity: 1,
          modifierNotes: 'pedas',
          lineTotalRupiah: 18_000,
        },
      ],
    };
    const kit = createService(makeContext(), duaBaris);
    kit.predict.mockResolvedValue(makePrediction('remove_item', [
      makeSlot('menu', 'Ayam Crispy', { display_number: 1, start: 0, end: 2 }),
      makeSlot('variant', 'pedas', { start: 2, end: 3 }),
    ]));

    await kit.service.handleTurn(makeRequest({ text: 'ayam crispy pedas tidak jadi' }));

    expect(kit.execute).toHaveBeenCalledWith(
      'remove_item', { requestId, orderItemId: pedasItemId }, context,
    );
  });
});
