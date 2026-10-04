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
    aliases: ['crispy', 'krispi', 'ayam krispi', 'ayam goreng', 'ayam'],
    tags: ['gurih', 'ringan'],
    isSpecial: true,
  },
  {
    displayNumber: 2,
    categoryName: 'Minuman',
    name: 'Es Teh Manis',
    description: 'Teh manis dingin.',
    priceRupiah: 6000,
    aliases: ['es teh', 'teh manis', 'ice tea', 'teh es', 'teh'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 3,
    categoryName: 'Dessert',
    name: 'Mango Yogurt',
    description: 'Yogurt dengan potongan mangga segar.',
    priceRupiah: 22000,
    aliases: ['yogurt mangga', 'yogurt', 'mango yoghurt', 'yoghurt'],
    tags: ['manis', 'segar', 'dingin'],
  },
  {
    displayNumber: 4,
    categoryName: 'Dessert',
    name: 'Chocolate Sundae',
    description: 'Es krim cokelat dengan saus cokelat.',
    priceRupiah: 20000,
    aliases: ['sundae cokelat', 'es krim cokelat', 'sundae', 'es krim'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 5,
    categoryName: 'Dessert',
    name: 'Strawberry Pie',
    description: 'Pai isi stroberi manis.',
    priceRupiah: 19000,
    aliases: ['pai stroberi', 'pie strawberry', 'pai'],
    tags: ['manis'],
  },
  {
    displayNumber: 6,
    categoryName: 'Dessert',
    name: 'Banana Smoothie',
    description: 'Smoothie pisang lembut.',
    priceRupiah: 21000,
    aliases: ['smoothie pisang', 'smoothie', 'jus pisang'],
    tags: ['manis', 'segar', 'dingin'],
  },
  {
    displayNumber: 7,
    categoryName: 'Makanan',
    name: 'Paket Nasi Ayam',
    description: 'Nasi putih dengan ayam crispy.',
    priceRupiah: 25000,
    aliases: ['paket nasi', 'nasi ayam', 'paket ayam', 'paket'],
    tags: ['gurih', 'mengenyangkan'],
  },
  {
    displayNumber: 8,
    categoryName: 'Makanan',
    name: 'Chicken Burger',
    description: 'Burger dengan patty ayam crispy.',
    priceRupiah: 26000,
    aliases: ['burger ayam', 'burger chicken', 'chicken burger'],
    tags: ['gurih'],
  },
  {
    displayNumber: 9,
    categoryName: 'Makanan',
    name: 'Cheeseburger',
    description: 'Burger daging sapi dengan keju leleh.',
    priceRupiah: 28000,
    // "burger" sengaja hanya di sini: alias yang menunjuk banyak item membuat
    // NLU memilih sembarang.
    aliases: ['burger keju', 'cheese burger', 'burger'],
    tags: ['gurih'],
  },
  {
    displayNumber: 10,
    categoryName: 'Makanan',
    name: 'Beef Burger Deluxe',
    description: 'Burger sapi dobel dengan sayur segar.',
    priceRupiah: 35000,
    aliases: ['burger sapi', 'beef burger', 'burger deluxe', 'deluxe'],
    tags: ['gurih', 'besar'],
    isSpecial: true,
  },
  {
    displayNumber: 11,
    categoryName: 'Makanan',
    name: 'Chicken Nugget',
    // Jumlah potong masuk deskripsi, bukan nama: "nugget enam" akan bentrok
    // dengan slot jumlah saat diucapkan.
    description: 'Nugget ayam enam potong.',
    priceRupiah: 18000,
    aliases: ['nugget', 'naget', 'nugget ayam', 'chicken naget'],
    tags: ['gurih', 'ringan'],
  },
  {
    displayNumber: 12,
    categoryName: 'Makanan',
    name: 'French Fries',
    description: 'Kentang goreng renyah.',
    priceRupiah: 15000,
    aliases: ['kentang', 'kentang goreng', 'fries', 'french fris'],
    tags: ['gurih', 'ringan'],
  },
  {
    displayNumber: 13,
    categoryName: 'Minuman',
    name: 'Coca-Cola',
    description: 'Minuman bersoda dingin.',
    priceRupiah: 10000,
    aliases: ['coca cola', 'coke', 'cola', 'koka kola'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 14,
    categoryName: 'Minuman',
    name: 'Fanta Orange',
    description: 'Soda rasa jeruk.',
    priceRupiah: 10000,
    aliases: ['fanta', 'fanta jeruk', 'orange'],
    tags: ['manis', 'dingin'],
  },
  {
    displayNumber: 15,
    categoryName: 'Minuman',
    name: 'Ice Lemon Tea',
    description: 'Teh lemon dingin.',
    priceRupiah: 12000,
    aliases: ['lemon tea', 'teh lemon', 'es lemon tea'],
    tags: ['manis', 'segar', 'dingin'],
  },
  {
    displayNumber: 16,
    categoryName: 'Minuman',
    name: 'Air Mineral',
    description: 'Air minum dalam kemasan.',
    priceRupiah: 6000,
    aliases: ['air', 'air putih', 'mineral', 'aqua'],
    tags: ['netral'],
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
