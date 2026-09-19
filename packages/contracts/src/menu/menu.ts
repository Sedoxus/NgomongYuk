import { z } from 'zod';
import { uuid, rupiah } from '../common/primitives.js';

/**
 * Kontrak publik untuk katalog menu (dibaca dari Postgres via API).
 * Ini bentuk yang lewat "kabel" FE <-> BE, bukan row database mentah.
 * Perhatikan priceRupiah di sini adalah number (bukan BigInt Prisma) karena
 * JSON tidak mengenal BigInt; backend mengonversi saat membentuk response.
 */

export const MenuCategorySchema = z.object({
  id: uuid,
  name: z.string().min(1).max(120),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
});
export type MenuCategory = z.infer<typeof MenuCategorySchema>;

export const MenuItemSchema = z.object({
  id: uuid,
  categoryId: uuid,
  displayNumber: z.number().int(),
  name: z.string().min(1).max(160),
  description: z.string().nullable(),
  priceRupiah: rupiah,
  /** Sebutan lain, mis. "crispy"/"krispi". Kosong = array kosong. */
  aliases: z.array(z.string()).default([]),
  /** Contoh: "manis", "pedas", "ringan". */
  tags: z.array(z.string()).default([]),
  isSpecial: z.boolean(),
  isAvailable: z.boolean(),
  imageUrl: z.string().url().nullable(),
});
export type MenuItem = z.infer<typeof MenuItemSchema>;

/** Response daftar menu: kategori beserta item di dalamnya. */
export const MenuListResponseSchema = z.object({
  categories: z.array(MenuCategorySchema),
  items: z.array(MenuItemSchema),
});
export type MenuListResponse = z.infer<typeof MenuListResponseSchema>;
