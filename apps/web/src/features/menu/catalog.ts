/**
 * Katalog menu board — apa yang dilihat pelanggan.
 *
 * Dibangkitkan dari tabel `menu_items` di Supabase; nomornya sama dengan
 * database, jadi "nomor sembilan" di layar dan di dapur merujuk barang yang
 * sama. Jangan diubah manual: perbarui database lalu bangkitkan ulang.
 *
 * `img` kosong berarti fotonya belum ada — kartunya menampilkan huruf awal.
 */

export type MenuItem = {
  id: number;
  name: string;
  price: number;
  img: string;
  stockWarning?: string;
};

export type MenuCategory = {
  category: string;
  items: MenuItem[];
};

export const menuCategories: MenuCategory[] = [
  {
    category: 'MAKANAN',
    items: [
      {
        id: 1,
        name: 'Ayam Crispy',
        price: 18000,
        img: 'https://images.unsplash.com/photo-1626082927389-6cd097cdc6ec?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 7,
        name: 'Paket Nasi Ayam',
        price: 25000,
        img: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 8,
        name: 'Chicken Burger',
        price: 26000,
        img: 'https://images.unsplash.com/photo-1615297928064-24977384d0da?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 9,
        name: 'Cheeseburger',
        price: 28000,
        img: 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 10,
        name: 'Beef Burger Deluxe',
        price: 35000,
        img: 'https://images.unsplash.com/photo-1586190848861-99aa4a171e90?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 11,
        name: 'Chicken Nugget',
        price: 18000,
        img: '',
      },
      {
        id: 12,
        name: 'French Fries',
        price: 15000,
        img: 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=400&q=80',
      },
    ],
  },
  {
    category: 'MINUMAN',
    items: [
      {
        id: 2,
        name: 'Es Teh Manis',
        price: 6000,
        img: '',
      },
      {
        id: 13,
        name: 'Coca-Cola',
        price: 10000,
        img: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 14,
        name: 'Fanta Orange',
        price: 10000,
        img: 'https://images.unsplash.com/photo-1624517452488-04869289c4ca?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 15,
        name: 'Ice Lemon Tea',
        price: 12000,
        img: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=400&q=80',
      },
      {
        id: 16,
        name: 'Air Mineral',
        price: 6000,
        img: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?auto=format&fit=crop&w=400&q=80',
      },
    ],
  },
  {
    category: 'DESSERT',
    items: [
      {
        id: 3,
        name: 'Mango Yogurt',
        price: 22000,
        img: '',
      },
      {
        id: 4,
        name: 'Chocolate Sundae',
        price: 20000,
        img: '',
      },
      {
        id: 5,
        name: 'Strawberry Pie',
        price: 19000,
        img: '',
      },
      {
        id: 6,
        name: 'Banana Smoothie',
        price: 21000,
        img: '',
      },
    ],
  },
];
