# Usulan Menu Final — NgomongYuk

Satu daftar untuk tiga tempat yang sekarang berbeda-beda:

| Tempat | Isi sekarang | Pemilik |
| --- | --- | --- |
| `apps/api/prisma/seed.ts` → Supabase | 6 item (4 dessert) | Jefferson |
| `services/nlu/data/menu.json` | cermin 6 item | Tim |
| `apps/web/src/features/menu/catalog.ts` | 12 item, nol yang sama | dari Jefferson |

Saat ini **tidak ada satu pun nama yang beririsan**, dan nomornya bertabrakan —
pelanggan melihat "No. 2 = 2 pc Ayam Goreng" sementara database membaca nomor 2
sebagai Es Teh Manis. Akibatnya tidak ada satu pun item di layar yang bisa
dipesan lewat suara.

## Dasar penyusunan

- **Berangkat dari 12 item di layar**, karena komposisinya realistis untuk
  drive-thru (ada ayam, burger, sisi, minuman) — bukan 6 item database yang
  4 di antaranya dessert.
- **Dua dessert dari database dipertahankan** (Mango Yogurt, Chocolate Sundae)
  supaya kerja yang sudah ada tidak terbuang dan kategori Dessert tetap terisi.
- **Nomor dikelompokkan per kategori** dengan jeda: makanan 1–9, minuman 10–19,
  dessert 20–29. Jadi menambah item baru tidak menggeser nomor yang sudah
  diucapkan pelanggan dan sudah tercetak di layar.
- **Alias ditulis dari cara orang benar-benar menyebut**, bukan terjemahan
  formal. Ini yang dipakai NLU untuk mengenali item dan dipakai ASR sebagai
  `initial_prompt`.
- Dua item sengaja **dihapus** dari daftar layar: Strawberry Pie dan Banana
  Smoothie (tidak ada di layar, dan dessert sudah cukup terwakili).

## Daftar usulan — 13 item

### Makanan (1–9)

| No | Nama | Harga | Alias | Varian |
| --- | --- | --- | --- | --- |
| 1 | Ayam Crispy | 18.000 | crispy, krispi, ayam krispi, ayam goreng, ayam | pedas, original, extra saus, tanpa tulang |
| 2 | Paket Nasi Ayam | 25.000 | paket nasi, nasi ayam, paket ayam, paket | pedas, original |
| 3 | Chicken Burger | 26.000 | burger ayam, burger chicken | pedas, tanpa sayur, extra saus |
| 4 | Cheeseburger | 28.000 | burger keju, cheese burger, burger | tanpa acar, extra keju, tanpa saus |
| 5 | Beef Burger Deluxe | 35.000 | burger sapi, beef burger, burger deluxe, deluxe | tanpa acar, extra keju, tanpa sayur |
| 6 | Chicken Nugget | 18.000 | nugget, naget, nugget ayam, chicken naget | saus sambal, saus tomat, tanpa saus |
| 7 | French Fries | 15.000 | kentang, kentang goreng, fries, french fris | extra saus, asin, tanpa garam |

### Minuman (10–19)

| No | Nama | Harga | Alias | Varian |
| --- | --- | --- | --- | --- |
| 10 | Es Teh Manis | 6.000 | es teh, teh manis, teh es, ice tea, teh | tanpa es, less sugar, tanpa gula, hangat |
| 11 | Coca-Cola | 10.000 | coca cola, coke, cola, koka kola | tanpa es, dingin |
| 12 | Fanta Orange | 10.000 | fanta, orange, fanta jeruk | tanpa es, dingin |
| 13 | Ice Lemon Tea | 12.000 | lemon tea, teh lemon, es lemon tea | tanpa es, less sugar |
| 14 | Air Mineral | 6.000 | air, air putih, mineral, aqua | dingin, biasa |

### Dessert (20–29)

| No | Nama | Harga | Alias | Varian |
| --- | --- | --- | --- | --- |
| 20 | Mango Yogurt | 22.000 | yogurt mangga, yogurt, mango yoghurt, yoghurt | tanpa topping, extra mangga |
| 21 | Chocolate Sundae | 20.000 | sundae cokelat, es krim cokelat, sundae, es krim | extra saus, tanpa kacang |

## Catatan penyusunan

**"2 pc Ayam Goreng" dihapus.** Di layar lama ada "1 pc" dan "2 pc" sebagai dua
item terpisah. Untuk pemesanan suara itu menyusahkan: pelanggan bilang "dua ayam
goreng" — maksudnya dua porsi item nomor 1, atau satu porsi item "2 pc"?
Ambiguitas ini tidak bisa diselesaikan model mana pun. Satu item saja, jumlahnya
lewat slot `quantity`.

**"Chicken Nugget (6pc)" jadi "Chicken Nugget".** Jumlah isi masuk deskripsi,
bukan nama — supaya tidak bertabrakan dengan slot jumlah saat diucapkan.

**Alias "burger" ditaruh di Cheeseburger**, bukan di tiga-tiganya. Kalau satu
alias menunjuk banyak item, NLU akan memilih sembarang. Lebih baik "burger"
berarti satu item tertentu, dan yang lain disebut lebih spesifik.

**Nomor 8, 9, 15–19, 22+ sengaja dikosongkan** sebagai ruang tumbuh.

## Yang perlu diubah setelah disetujui

1. `apps/api/prisma/seed.ts` — daftar item + kategori (**Jefferson**, karena
   menyentuh database). Perlu dijalankan ulang seed-nya.
2. `services/nlu/data/menu.json` — cermin dari seed (**Tim**).
3. `apps/web/src/features/menu/catalog.ts` — menu board, plus foto tiap item
   (**Tim**).
4. `apps/web/src/features/menu/dbCatalog.ts` — dibangkitkan ulang dari
   `menu.json` (**Tim**).

Setelah itu `initial_prompt` ASR ikut terbarui sendiri, karena dibangun dari
`menu.json`.

## Pertanyaan yang perlu dijawab dulu

1. **Harga** — angka di atas diambil apa adanya dari layar. Perlu dicek ulang?
2. **Foto** — sekarang hotlink ke Unsplash. Dipindah ke `public/menu/` atau ke
   kolom `image_url` di database?
3. **Stok** — "Sisa 2" di layar masih data contoh. Tabel stok belum ada di
   skema; perlu kolom `stock_quantity` di `menu_items` atau tabel terpisah.
