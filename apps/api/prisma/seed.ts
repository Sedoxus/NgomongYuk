import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, Prisma } from '../generated/prisma/client.js';

// Seed menulis ke database, jadi tipenya mengikuti Prisma (BigInt untuk rupiah,
// Prisma.JsonNull untuk kolom Json kosong). Contract Zod dipakai di lapisan API,
// bukan di sini.
const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

type CategorySeed = {
  name: string;
  sortOrder: number;
};

type MenuItemSeed = {
  displayNumber: number;
  categoryName: string;
  name: string;
  description?: string;
  priceRupiah: number;
  aliases?: string[];
  tags?: string[];
  isSpecial?: boolean;
};

const categories: CategorySeed[] = [
  { name: 'Makanan', sortOrder: 1 },
  { name: 'Minuman', sortOrder: 2 },
  { name: 'Dessert', sortOrder: 3 },
];

const menuItems: MenuItemSeed[] = [
  {
    displayNumber: 1,
    categoryName: 'Makanan',
    name: 'Ayam Crispy',
    description: 'Ayam goreng tepung renyah khas NgomongYuk.',
    priceRupiah: 18000,
    aliases: ['crispy', 'krispi', 'ayam krispi', 'ayam goreng'],
    tags: ['gurih', 'ringan'],
    isSpecial: true,
  },
  {
    displayNumber: 2,
    categoryName: 'Minuman',
    name: 'Es Teh Manis',
    description: 'Teh manis dingin.',
    priceRupiah: 6000,
    aliases: ['es teh', 'teh manis'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 3,
    categoryName: 'Dessert',
    name: 'Mango Yogurt',
    description: 'Yogurt dengan potongan mangga segar.',
    priceRupiah: 22000,
    aliases: ['yogurt mangga'],
    tags: ['manis', 'segar', 'dingin'],
  },
  {
    displayNumber: 4,
    categoryName: 'Dessert',
    name: 'Chocolate Sundae',
    description: 'Es krim cokelat dengan saus cokelat.',
    priceRupiah: 20000,
    aliases: ['sundae cokelat', 'es krim cokelat'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 5,
    categoryName: 'Dessert',
    name: 'Strawberry Pie',
    description: 'Pai isi stroberi manis.',
    priceRupiah: 19000,
    aliases: ['pai stroberi'],
    tags: ['manis'],
  },
  {
    displayNumber: 6,
    categoryName: 'Dessert',
    name: 'Banana Smoothie',
    description: 'Smoothie pisang lembut.',
    priceRupiah: 21000,
    aliases: ['smoothie pisang'],
    tags: ['manis', 'segar', 'dingin'],
  },
];

// Helper: kolom Json Prisma tidak menerima `null` biasa; pakai Prisma.JsonNull.
function toJson(value?: string[]): Prisma.InputJsonValue | typeof Prisma.JsonNull {
  return value && value.length > 0 ? value : Prisma.JsonNull;
}

async function main() {
  const categoryIdByName = new Map<string, string>();
  for (const category of categories) {
    const row = await prisma.menuCategory.upsert({
      where: { name: category.name },
      update: { sortOrder: category.sortOrder, isActive: true },
      create: {
        name: category.name,
        sortOrder: category.sortOrder,
        isActive: true,
      },
    });
    categoryIdByName.set(row.name, row.id);
  }

  for (const item of menuItems) {
    const categoryId = categoryIdByName.get(item.categoryName);
    if (!categoryId) {
      throw new Error(`Kategori tidak ditemukan untuk item: ${item.name}`);
    }

    const data = {
      categoryId,
      name: item.name,
      description: item.description ?? null,
      priceRupiah: BigInt(item.priceRupiah),
      aliases: toJson(item.aliases),
      tags: toJson(item.tags),
      isSpecial: item.isSpecial ?? false,
      isAvailable: true,
    };

    await prisma.menuItem.upsert({
      where: { displayNumber: item.displayNumber },
      update: data,
      create: { displayNumber: item.displayNumber, ...data },
    });
  }

  const categoryCount = await prisma.menuCategory.count();
  const itemCount = await prisma.menuItem.count();
  console.log(`Seed selesai: ${categoryCount} kategori, ${itemCount} menu item.`);
}

main()
  .catch((error) => {
    console.error('Seed gagal:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
