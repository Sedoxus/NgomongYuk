/**
 * Menu yang benar-benar ada di database — satu-satunya yang boleh dipesan.
 *
 * Dibangkitkan dari tabel `menu_items` di Supabase. Nomornya sama dengan
 * database dan dengan menu board, jadi "nomor sembilan" merujuk barang yang
 * sama di layar, di NLU, dan di dapur. Jangan diubah manual: perbarui database
 * lalu bangkitkan ulang file ini bersama `services/nlu/data/menu.json`.
 */

export type DbMenuItem = {
  displayNumber: number;
  name: string;
  category: string;
  priceRupiah: number;
  aliases: string[];
  variants: string[];
};

export const dbMenu: DbMenuItem[] = [
  {
    displayNumber: 1,
    name: 'Ayam Crispy',
    category: 'Makanan',
    priceRupiah: 18000,
    aliases: ['crispy', 'krispi', 'ayam krispi', 'ayam goreng', 'ayam'],
    variants: ['pedas', 'original', 'extra saus', 'tanpa tulang'],
  },
  {
    displayNumber: 2,
    name: 'Es Teh Manis',
    category: 'Minuman',
    priceRupiah: 6000,
    aliases: ['es teh', 'teh manis', 'ice tea', 'teh es', 'teh'],
    variants: ['tanpa es', 'less sugar', 'tanpa gula', 'hangat'],
  },
  {
    displayNumber: 3,
    name: 'Mango Yogurt',
    category: 'Dessert',
    priceRupiah: 22000,
    aliases: ['yogurt mangga', 'yogurt', 'mango yoghurt', 'yoghurt'],
    variants: ['tanpa topping', 'extra mangga'],
  },
  {
    displayNumber: 4,
    name: 'Chocolate Sundae',
    category: 'Dessert',
    priceRupiah: 20000,
    aliases: ['sundae cokelat', 'es krim cokelat', 'sundae', 'es krim'],
    variants: ['extra saus', 'tanpa kacang'],
  },
  {
    displayNumber: 5,
    name: 'Strawberry Pie',
    category: 'Dessert',
    priceRupiah: 19000,
    aliases: ['pai stroberi', 'pie strawberry', 'pai'],
    variants: ['hangat'],
  },
  {
    displayNumber: 6,
    name: 'Banana Smoothie',
    category: 'Dessert',
    priceRupiah: 21000,
    aliases: ['smoothie pisang', 'smoothie', 'jus pisang'],
    variants: ['tanpa gula', 'extra susu'],
  },
  {
    displayNumber: 7,
    name: 'Paket Nasi Ayam',
    category: 'Makanan',
    priceRupiah: 25000,
    aliases: ['paket nasi', 'nasi ayam', 'paket ayam', 'paket'],
    variants: ['pedas', 'original'],
  },
  {
    displayNumber: 8,
    name: 'Chicken Burger',
    category: 'Makanan',
    priceRupiah: 26000,
    aliases: ['burger ayam', 'burger chicken', 'chicken burger'],
    variants: ['pedas', 'tanpa sayur', 'extra saus'],
  },
  {
    displayNumber: 9,
    name: 'Cheeseburger',
    category: 'Makanan',
    priceRupiah: 28000,
    aliases: ['burger keju', 'cheese burger', 'burger'],
    variants: ['tanpa acar', 'extra keju', 'tanpa saus'],
  },
  {
    displayNumber: 10,
    name: 'Beef Burger Deluxe',
    category: 'Makanan',
    priceRupiah: 35000,
    aliases: ['burger sapi', 'beef burger', 'burger deluxe', 'deluxe'],
    variants: ['tanpa acar', 'extra keju', 'tanpa sayur'],
  },
  {
    displayNumber: 11,
    name: 'Chicken Nugget',
    category: 'Makanan',
    priceRupiah: 18000,
    aliases: ['nugget', 'naget', 'nugget ayam', 'chicken naget'],
    variants: ['saus sambal', 'saus tomat', 'tanpa saus'],
  },
  {
    displayNumber: 12,
    name: 'French Fries',
    category: 'Makanan',
    priceRupiah: 15000,
    aliases: ['kentang', 'kentang goreng', 'fries', 'french fris'],
    variants: ['extra saus', 'asin', 'tanpa garam'],
  },
  {
    displayNumber: 13,
    name: 'Coca-Cola',
    category: 'Minuman',
    priceRupiah: 10000,
    aliases: ['coca cola', 'coke', 'cola', 'koka kola'],
    variants: ['tanpa es', 'dingin'],
  },
  {
    displayNumber: 14,
    name: 'Fanta Orange',
    category: 'Minuman',
    priceRupiah: 10000,
    aliases: ['fanta', 'fanta jeruk', 'orange'],
    variants: ['tanpa es', 'dingin'],
  },
  {
    displayNumber: 15,
    name: 'Ice Lemon Tea',
    category: 'Minuman',
    priceRupiah: 12000,
    aliases: ['lemon tea', 'teh lemon', 'es lemon tea'],
    variants: ['tanpa es', 'less sugar'],
  },
  {
    displayNumber: 16,
    name: 'Air Mineral',
    category: 'Minuman',
    priceRupiah: 6000,
    aliases: ['air', 'air putih', 'mineral', 'aqua'],
    variants: ['dingin', 'biasa'],
  },
];

/** Semua sebutan satu item: nama resmi + alias. */
function surfaces(item: DbMenuItem): string[] {
  return [item.name, ...item.aliases];
}

/**
 * Cari item dari sebutan pelanggan. Mengembalikan undefined kalau tidak ada di
 * database — pemanggil wajib menolaknya, bukan menebak item lain.
 */
export function findOrderable(spoken: string): DbMenuItem | undefined {
  const needle = spoken.trim().toLowerCase();
  return dbMenu.find((item) => surfaces(item).some((s) => s.toLowerCase() === needle));
}

export function findOrderableByNumber(displayNumber: number): DbMenuItem | undefined {
  return dbMenu.find((item) => item.displayNumber === displayNumber);
}
