import { Injectable } from '@nestjs/common';
import type { MenuListResponse, MenuCategory, MenuItem } from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';

export type MenuFilters = {
  category?: string;
  tag?: string;
  special?: boolean;
  available?: boolean;
};

/**
 * Membaca katalog menu dari Postgres dan mengubahnya menjadi bentuk kontrak
 * publik. Di sinilah "penerjemahan" lapisan terjadi:
 * - BigInt (priceRupiah di DB) -> number (JSON tidak mengenal BigInt)
 * - Json (aliases/tags) -> string[] yang aman
 */
@Injectable()
export class MenuService {
  constructor(private readonly prisma: PrismaService) {}

  async getMenu(filters: MenuFilters = {}): Promise<MenuListResponse> {
    const [categoryRows, itemRows] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.menuItem.findMany({
        orderBy: { displayNumber: 'asc' },
      }),
    ]);

    const categoryFilter = filters.category?.trim().toLowerCase();
    const tagFilter = filters.tag?.trim().toLowerCase();
    const categories = categoryRows
      .filter((category) => category.isActive)
      .filter(
        (category) =>
          !categoryFilter ||
          category.id === categoryFilter ||
          category.name.toLowerCase() === categoryFilter,
      )
      .sort(
        (first, second) =>
          first.sortOrder - second.sortOrder || first.name.localeCompare(second.name),
      )
      .map(toMenuCategory);
    const categoryIds = new Set(categories.map(({ id }) => id));
    const items = itemRows
      .map(toMenuItem)
      .filter(
        (item) =>
          categoryIds.has(item.categoryId) &&
          (!tagFilter || item.tags.some((tag) => tag.toLowerCase() === tagFilter)) &&
          (filters.special === undefined || item.isSpecial === filters.special) &&
          (filters.available === undefined || item.isAvailable === filters.available),
      )
      .sort((first, second) => first.displayNumber - second.displayNumber);

    return { categories, items };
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
