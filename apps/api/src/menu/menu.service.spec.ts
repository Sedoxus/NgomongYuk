jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));

import { MenuService } from './menu.service';
import type { PrismaService } from '../prisma/prisma.service';

const foodCategoryId = '11111111-1111-4111-8111-111111111111';
const drinkCategoryId = '22222222-2222-4222-8222-222222222222';
const hiddenCategoryId = '33333333-3333-4333-8333-333333333333';

const categories = [
  { id: drinkCategoryId, name: 'Minuman', sortOrder: 2, isActive: true },
  { id: hiddenCategoryId, name: 'Tersembunyi', sortOrder: 0, isActive: false },
  { id: foodCategoryId, name: 'Makanan', sortOrder: 1, isActive: true },
];

const baseItem = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  categoryId: foodCategoryId,
  displayNumber: 2,
  name: 'Ayam Crispy',
  description: 'Ayam renyah',
  priceRupiah: 18_000n,
  aliases: ['ayam'],
  tags: ['gurih'],
  isSpecial: true,
  isAvailable: true,
  imageUrl: null,
};

const items = [
  {
    ...baseItem,
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    categoryId: hiddenCategoryId,
    displayNumber: 1,
    name: 'Menu Tersembunyi',
  },
  {
    ...baseItem,
    id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    categoryId: drinkCategoryId,
    displayNumber: 3,
    name: 'Es Teh Manis',
    priceRupiah: 6_000n,
    tags: ['manis', 'dingin'],
    isSpecial: false,
    isAvailable: false,
  },
  baseItem,
  {
    ...baseItem,
    id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    categoryId: drinkCategoryId,
    displayNumber: 4,
    name: 'Mango Yogurt',
    priceRupiah: 22_000n,
    tags: ['manis', 'segar'],
  },
];

describe('MenuService', () => {
  let service: MenuService;
  let findCategories: jest.Mock;
  let findItems: jest.Mock;

  beforeEach(() => {
    findCategories = jest.fn().mockResolvedValue(categories);
    findItems = jest.fn().mockResolvedValue(items);
    service = new MenuService({
      menuCategory: { findMany: findCategories },
      menuItem: { findMany: findItems },
    } as unknown as PrismaService);
  });

  it('returns active categories and their items in menu order with database prices', async () => {
    const menu = await service.getMenu();

    expect(menu.categories.map(({ name }) => name)).toEqual(['Makanan', 'Minuman']);
    expect(menu.items.map(({ displayNumber }) => displayNumber)).toEqual([2, 3, 4]);
    expect(menu.items[0].priceRupiah).toBe(18_000);
    expect(menu.items.some(({ name }) => name === 'Menu Tersembunyi')).toBe(false);
  });

  it('filters category names without changing the original menu data', async () => {
    const menu = await service.getMenu({ category: 'makanan' });

    expect(menu.categories.map(({ name }) => name)).toEqual(['Makanan']);
    expect(menu.items.map(({ name }) => name)).toEqual(['Ayam Crispy']);
  });

  it('filters items by tag regardless of input casing', async () => {
    const menu = await service.getMenu({ tag: 'MANIS' });

    expect(menu.items.map(({ name }) => name)).toEqual(['Es Teh Manis', 'Mango Yogurt']);
  });

  it('filters special items', async () => {
    const menu = await service.getMenu({ special: true });

    expect(menu.items.map(({ name }) => name)).toEqual(['Ayam Crispy', 'Mango Yogurt']);
  });

  it('can show only unavailable items without dropping them from the catalog', async () => {
    const menu = await service.getMenu({ available: false });

    expect(menu.items.map(({ name }) => name)).toEqual(['Es Teh Manis']);
    expect(menu.items[0].isAvailable).toBe(false);
  });

  it('propagates database failures to the HTTP error boundary', async () => {
    findItems.mockRejectedValueOnce(new Error('database unavailable'));

    await expect(service.getMenu()).rejects.toThrow('database unavailable');
  });

  it('serves repeated reads from the catalog cache until the TTL expires', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    try {
      await service.getMenu();
      await service.getMenu({ category: 'makanan' });
      expect(findCategories).toHaveBeenCalledTimes(1);
      expect(findItems).toHaveBeenCalledTimes(1);

      now.mockReturnValue(1_000_000 + 60_001);
      await service.getMenu();
      expect(findCategories).toHaveBeenCalledTimes(2);
      expect(findItems).toHaveBeenCalledTimes(2);
    } finally {
      now.mockRestore();
    }
  });

  it('does not cache a failed read', async () => {
    findItems.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(service.getMenu()).rejects.toThrow('database unavailable');

    const menu = await service.getMenu();
    expect(menu.items).toHaveLength(3);
    expect(findItems).toHaveBeenCalledTimes(2);
  });
});
