jest.mock('../order/order-action.service', () => ({ OrderActionService: class {} }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { BadRequestException } from '@nestjs/common';
import type { OrderSummary } from '@ngomongyuk/contracts';
import { MenuService } from '../menu/menu.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import { ToolRegistryService } from './tool-registry.service';
import { ToolExecutorService } from './tool-executor.service';

const sessionId = '11111111-1111-4111-8111-111111111111';
const requestId = '22222222-2222-4222-8222-222222222222';
const menuItemId = '33333333-3333-4333-8333-333333333333';
const orderItemId = '44444444-4444-4444-8444-444444444444';
const context = { sessionId, turnId: '1', requestId };
const summary: OrderSummary = {
  id: menuItemId,
  sessionId,
  orderNumber: null,
  status: 'draft',
  totalAmountRupiah: 0,
  version: 1,
  confirmedVia: null,
  items: [],
};

describe('ToolExecutorService', () => {
  const actions = {
    addItems: jest.fn(),
    removeItem: jest.fn(),
    updateQuantity: jest.fn(),
    updateNote: jest.fn(),
    confirmOrder: jest.fn(),
  };
  let executor: ToolExecutorService;

  beforeEach(() => {
    jest.clearAllMocks();
    Object.values(actions).forEach((handler) => handler.mockResolvedValue(summary));
    const registry = new ToolRegistryService(
      { getMenu: () => Promise.resolve({ categories: [], items: [] }) } as unknown as MenuService,
      { findBySessionId: () => Promise.resolve(summary) } as unknown as OrderQueryService,
      actions as unknown as OrderActionService,
    );
    executor = new ToolExecutorService(registry);
  });

  it('normalizes the result and passes the session and validated arguments', async () => {
    const input = { requestId, items: [{ menuItemId, quantity: 2 }] };
    await expect(executor.execute('add_items', input, context)).resolves.toEqual({
      toolName: 'add_items',
      mode: 'mutate',
      data: summary,
    });
    expect(actions.addItems).toHaveBeenCalledWith({ sessionId }, input);
  });

  it.each([
    { items: [{ menuItemId, quantity: 2 }] },
    { requestId, items: [{ menuItemId, quantity: 0 }] },
    { requestId, items: [{ menuItemId, quantity: 2, priceRupiah: 1 }] },
    { requestId: menuItemId, items: [{ menuItemId, quantity: 2 }] },
  ])('rejects invalid/untrusted input before mutation: %j', async (input) => {
    await expect(executor.execute('add_items', input, context)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(actions.addItems).not.toHaveBeenCalled();
  });

  it('requires a mutation request ID in context', async () => {
    await expect(
      executor.execute('confirm_order', { requestId }, { ...context, requestId: '' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(actions.confirmOrder).not.toHaveBeenCalled();
  });

  it('rejects an unknown tool', async () => {
    await expect(executor.execute('delete_everything', {}, context)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it.each([
    ['remove_item', { requestId, orderItemId }, 'removeItem'],
    ['update_quantity', { requestId, orderItemId, quantity: 3 }, 'updateQuantity'],
    ['update_note', { requestId, orderItemId, modifierNotes: 'tanpa es' }, 'updateNote'],
    ['confirm_order', { requestId }, 'confirmOrder'],
  ] as const)('routes %s to the correct domain operation', async (name, input, handler) => {
    await expect(executor.execute(name, input, context)).resolves.toMatchObject({ data: summary });
    expect(actions[handler]).toHaveBeenCalledWith({ sessionId }, input);
    expect(Object.values(actions).reduce((count, fn) => count + fn.mock.calls.length, 0)).toBe(1);
  });

  it.each(['search_menu', 'get_specials', 'get_order_summary'])(
    '%s never invokes order mutations',
    async (name) => {
      await expect(executor.execute(name, {}, context)).resolves.toMatchObject({ mode: 'read' });
      for (const handler of Object.values(actions)) expect(handler).not.toHaveBeenCalled();
    },
  );
});
