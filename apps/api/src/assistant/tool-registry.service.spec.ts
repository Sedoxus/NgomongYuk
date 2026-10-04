jest.mock('../order/order-action.service', () => ({ OrderActionService: class {} }));
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { BadRequestException } from '@nestjs/common';
import type { MenuItem } from '@ngomongyuk/contracts';
import { MenuService } from '../menu/menu.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import { ToolRegistryService } from './tool-registry.service';

const categoryId = '11111111-1111-4111-8111-111111111111';
const item: MenuItem = {
  id: '22222222-2222-4222-8222-222222222222',
  categoryId,
  displayNumber: 1,
  name: 'Es Teh',
  description: null,
  priceRupiah: 5_000,
  aliases: ['teh manis'],
  tags: ['manis'],
  isSpecial: true,
  isAvailable: true,
  imageUrl: null,
};
const context = { sessionId: categoryId, turnId: '1', requestId: categoryId };

describe('ToolRegistryService', () => {
  const getMenu = jest.fn();
  const findBySessionId = jest.fn();
  let registry: ToolRegistryService;

  beforeEach(() => {
    jest.clearAllMocks();
    getMenu.mockResolvedValue({
      categories: [{ id: categoryId, name: 'Minuman', sortOrder: 1, isActive: true }],
      items: [item, { ...item, id: '33333333-3333-4333-8333-333333333333', isAvailable: false }],
    });
    findBySessionId.mockResolvedValue(null);
    registry = new ToolRegistryService(
      { getMenu } as unknown as MenuService,
      { findBySessionId } as unknown as OrderQueryService,
      {} as OrderActionService,
    );
  });

  it('registers only the eight approved tools with read/mutate modes', () => {
    expect(registry.list().map(({ name }) => name)).toEqual([
      'search_menu',
      'get_specials',
      'get_order_summary',
      'add_items',
      'remove_item',
      'update_quantity',
      'update_note',
      'confirm_order',
    ]);
    expect(registry.get('get_order_summary').mode).toBe('read');
    expect(registry.get('confirm_order').mode).toBe('mutate');
  });

  it.each(['drop_table', '__proto__', 'constructor'])('rejects foreign tool %s', (name) => {
    expect(() => registry.get(name)).toThrow(BadRequestException);
  });

  it('searches aliases/taste and excludes unavailable items', async () => {
    await expect(
      registry.get('search_menu').execute(context, { query: 'TEH MANIS', taste: 'manis' }),
    ).resolves.toEqual([item]);
  });

  it('does not recommend items from inactive categories', async () => {
    getMenu.mockResolvedValue({ categories: [], items: [item] });
    await expect(registry.get('search_menu').execute(context, {})).resolves.toEqual([]);
  });

  it('returns available specials only', async () => {
    await expect(registry.get('get_specials').execute(context, {})).resolves.toEqual([item]);
  });

  it('reads an empty session summary without preparing or mutating an order', async () => {
    await expect(registry.get('get_order_summary').execute(context, {})).resolves.toBeNull();
    expect(findBySessionId).toHaveBeenCalledWith(categoryId);
  });
});
