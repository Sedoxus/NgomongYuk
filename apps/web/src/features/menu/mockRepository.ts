import type { MenuCategory, MenuItem, MenuListResponse } from '@ngomongyuk/contracts';
import type { MenuRepository } from './repository';

/**
 * Cermin isi tabel menu_categories / menu_items (lihat apps/api/prisma/seed.ts).
 * Nomor menu wajib sama dengan database: "nomor empat" harus berarti barang
 * yang sama di menu board, OCB, dapur, dan NLU.
 */

const CATEGORIES: MenuCategory[] = [
  { id: 'c1111111-1111-4111-8111-111111111111', name: 'Makanan', sortOrder: 1, isActive: true },
  { id: 'c2222222-2222-4222-8222-222222222222', name: 'Minuman', sortOrder: 2, isActive: true },
  { id: 'c3333333-3333-4333-8333-333333333333', name: 'Dessert', sortOrder: 3, isActive: true },
];

const [MAKANAN, MINUMAN, DESSERT] = CATEGORIES.map((c) => c.id) as [string, string, string];

const ITEMS: MenuItem[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    categoryId: MAKANAN,
    displayNumber: 1,
    name: 'Ayam Crispy',
    description: 'Ayam goreng tepung renyah khas NgomongYuk.',
    priceRupiah: 18000,
    aliases: ['crispy', 'krispi', 'ayam krispi', 'ayam goreng'],
    tags: ['gurih', 'ringan'],
    isSpecial: true,
    isAvailable: true,
    imageUrl: null,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    categoryId: MINUMAN,
    displayNumber: 2,
    name: 'Es Teh Manis',
    description: 'Teh manis dingin.',
    priceRupiah: 6000,
    aliases: ['es teh', 'teh manis'],
    tags: ['manis', 'dingin'],
    isSpecial: false,
    isAvailable: true,
    imageUrl: null,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    categoryId: DESSERT,
    displayNumber: 3,
    name: 'Mango Yogurt',
    description: 'Yogurt dengan potongan mangga segar.',
    priceRupiah: 22000,
    aliases: ['yogurt mangga'],
    tags: ['manis', 'segar', 'dingin'],
    isSpecial: false,
    isAvailable: true,
    imageUrl: null,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    categoryId: DESSERT,
    displayNumber: 4,
    name: 'Chocolate Sundae',
    description: 'Es krim cokelat dengan saus cokelat.',
    priceRupiah: 20000,
    aliases: ['sundae cokelat', 'es krim cokelat'],
    tags: ['manis', 'dingin'],
    isSpecial: false,
    isAvailable: true,
    imageUrl: null,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    categoryId: DESSERT,
    displayNumber: 5,
    name: 'Strawberry Pie',
    description: 'Pai isi stroberi manis.',
    priceRupiah: 19000,
    aliases: ['pai stroberi'],
    tags: ['manis'],
    isSpecial: false,
    isAvailable: true,
    imageUrl: null,
  },
  {
    id: '66666666-6666-4666-8666-666666666666',
    categoryId: DESSERT,
    displayNumber: 6,
    name: 'Banana Smoothie',
    description: 'Smoothie pisang lembut.',
    priceRupiah: 21000,
    aliases: ['smoothie pisang'],
    tags: ['manis', 'segar', 'dingin'],
    isSpecial: false,
    isAvailable: true,
    imageUrl: null,
  },
];

export class MockMenuRepository implements MenuRepository {
  async list(): Promise<MenuListResponse> {
    await new Promise((r) => setTimeout(r, 120));
    return { categories: structuredClone(CATEGORIES), items: structuredClone(ITEMS) };
  }
}
