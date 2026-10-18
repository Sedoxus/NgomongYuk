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
// Katalog hampir tidak pernah berubah, tapi satu giliran asisten bisa membacanya
// 1–2 kali. Cache singkat di memori memangkas query itu. Validasi harga dan
// ketersediaan saat mutasi order TIDAK memakai cache ini; itu tetap dibaca dari DB.
const MENU_CACHE_TTL_MS = 60_000;

type Catalog = MenuListResponse;

@Injectable()
export class MenuService {
  private cached: { expiresAt: number; catalog: Promise<Catalog> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async getMenu(filters: MenuFilters = {}): Promise<MenuListResponse> {
    const catalog = await this.loadCatalog();

    const categoryFilter = filters.category?.trim().toLowerCase();
    const tagFilter = filters.tag?.trim().toLowerCase();
    const categories = catalog.categories.filter(
      (category) =>
        !categoryFilter ||
        category.id === categoryFilter ||
        category.name.toLowerCase() === categoryFilter,
    );
    const categoryIds = new Set(categories.map(({ id }) => id));
    const items = catalog.items.filter(
      (item) =>
        categoryIds.has(item.categoryId) &&
        (!tagFilter || item.tags.some((tag) => tag.toLowerCase() === tagFilter)) &&
        (filters.special === undefined || item.isSpecial === filters.special) &&
        (filters.available === undefined || item.isAvailable === filters.available),
    );

    return { categories, items };
  }

  private loadCatalog(): Promise<Catalog> {
    const now = Date.now();
    if (this.cached && this.cached.expiresAt > now) {
      return this.cached.catalog;
    }

    const catalog = this.readCatalog();
    this.cached = { expiresAt: now + MENU_CACHE_TTL_MS, catalog };
    // Jangan menyimpan kegagalan; giliran berikutnya langsung membaca ulang.
    catalog.catch(() => {
      if (this.cached?.catalog === catalog) this.cached = null;
    });
    return catalog;
  }

  private async readCatalog(): Promise<Catalog> {
    const [categoryRows, itemRows] = await Promise.all([
      this.prisma.menuCategory.findMany({
        where: { isActive: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.menuItem.findMany({
        orderBy: { displayNumber: 'asc' },
      }),
    ]);

    const categories = categoryRows
      .filter((category) => category.isActive)
      .sort(
        (first, second) =>
          first.sortOrder - second.sortOrder || first.name.localeCompare(second.name),
      )
      .map(toMenuCategory);
    const categoryIds = new Set(categories.map(({ id }) => id));
    const items = itemRows
      .map(toMenuItem)
      .filter((item) => categoryIds.has(item.categoryId))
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
