import { Injectable } from '@nestjs/common';
import type { MenuListResponse, MenuCategory, MenuItem } from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Membaca katalog menu dari Postgres dan mengubahnya menjadi bentuk kontrak
 * publik. Di sinilah "penerjemahan" lapisan terjadi:
 * - BigInt (priceRupiah di DB) -> number (JSON tidak mengenal BigInt)
 * - Json (aliases/tags) -> string[] yang aman
 */
@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async getMenu(): Promise<MenuListResponse> {
    const [categories, items] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.menuItem.findMany({
        orderBy: { displayNumber: 'asc' },
      }),
    ]);

    return {
      categories: categories.map(toMenuCategory),
      items: items.map(toMenuItem),
    };
  }
}

// Ubah aliases/tags (Json Prisma) menjadi array string yang aman untuk kontrak.
function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((entry): entry is string => typeof entry === 'string');
  }
  return [];
}

function toMenuCategory(row: {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
}): MenuCategory {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
  };
}

function toMenuItem(row: {
  id: string;
  categoryId: string;
  displayNumber: number;
  name: string;
  description: string | null;
  priceRupiah: bigint;
  aliases: unknown;
  tags: unknown;
  isSpecial: boolean;
  isAvailable: boolean;
  imageUrl: string | null;
}): MenuItem {
  return {
    id: row.id,
    categoryId: row.categoryId,
    displayNumber: row.displayNumber,
    name: row.name,
    description: row.description,
    priceRupiah: Number(row.priceRupiah),
    aliases: toStringArray(row.aliases),
    tags: toStringArray(row.tags),
    isSpecial: row.isSpecial,
    isAvailable: row.isAvailable,
    imageUrl: row.imageUrl,
  };
}
