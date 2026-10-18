# Temuan uji suara — ditunda, belum diperbaiki

Ditulis 18 Oktober 2026, setelah menguji `/order` dengan suara sungguhan
(bukan TTS) memakai ASR + IndoBERT yang berjalan lokal.

Perbaikan untuk temuan ini sempat dikerjakan di frontend (`applyUtterance` di
`apps/web/src/features/order/orderLines.ts`), tapi rancangan berubah: pesanan
sekarang dikelola backend lewat `apps/api/src/assistant/`. Kode frontend itu
tidak lagi dipakai `OrderPage`, jadi **temuannya disimpan di sini** untuk
diperiksa ulang di `intent-router.ts` dan `tool-executor.service.ts`.

Yang dicatat di bawah adalah perilaku yang **teramati**, bukan dugaan. Intent
dan slot disalin dari panel "Yang kami pahami" di layar.

## 1. Jumlah yang disebut setelah nama menu

Ucapan: **"Ayam Kristi 5."** (ASR salah dengar "Ayam Crispy 5")

```
intent  add_order (100%)
slots   menu: Ayam Crispy #1 | quantity: 5 | menu: .
```

Masuk ke pesanan sebagai **1 × Ayam Crispy**, bukan 5.

Pola `{menu} {qty}` ada di data latih (`templates.py`: `"{lead} {menu} {qty} {tail}"`),
jadi model memang dilatih mengenalinya. Yang gagal penerapannya, bukan
pemahamannya.

**Perlu dicek:** apakah router backend mengikat `quantity` yang muncul
*setelah* slot `menu`, atau hanya yang mendahuluinya.

## 2. Koreksi jumlah atas menu yang belum dipesan

Ucapan: **"Air Mineral 5, eh nggak jadi deh, air mineralnya 3 aja, nanti 2 sisanya Coca-Cola aja."**

```
intent  update_quantity (99%)
slots   menu: Air Mineral #16 | quantity: 5 | menu: , | menu: Air Mineral #16
        quantity: 3 | quantity: 2 | menu: sisanya | menu: Coca-Cola #13
```

Pesanan **tidak berubah sama sekali**, karena Air Mineral belum pernah masuk.
Pelanggan merasa sudah memesan dan akan mengulang terus.

**Perlu dicek:** apakah `update_quantity` atas item yang belum ada di pesanan
memasukkannya, atau diabaikan diam-diam.

## 3. Ralat diri menghasilkan baris ganda

Dari ucapan yang sama: "5, eh, 3 aja" untuk satu menu. Penerapan yang naif
menghasilkan **dua baris Air Mineral** (5 dan 3), bukan satu baris berisi 3.

**Perlu dicek:** apakah penyebutan terakhir untuk tiap menu yang menang.

## 4. Tanda baca ditandai sebagai nama menu

Whisper menutup kalimat dengan titik, dan model slot sesekali menandainya
sebagai `B-menu`. Akibatnya pelanggan dibalas:

> **. tidak ada di menu kami.**

Terlihat juga pada koma di temuan 2 (`menu: ,`).

**Perlu dicek:** apakah slot `menu` yang isinya tanpa huruf maupun angka
dibuang sebelum dicocokkan ke katalog.

## 5. Beberapa perintah dalam satu ucapan

Ucapan: **"Burger biasanya, 5, 3, pedes, 2 ga, pedesnya ga jadi, satunya juga pedes lagi deh."**

```
intent  update_quantity (52%, needs_review)
```

Ini berisi tiga perintah: tetapkan 5, ralat jadi 3, lalu satu di antaranya
jangan pedas. Kontrak NLU memberi **satu intent per ucapan**, jadi perintah
kedua dan ketiga tidak punya tempat untuk disimpan.

Ini batas rancangan, bukan bug yang bisa ditambal di penerapan. Confidence 52%
dan tanda `needs_review` adalah model yang jujur bahwa ia bingung — perilaku
itu sudah benar.

## 6. Mikrofon tidak berhenti saat halaman ditinggalkan

`useAsrStream` menutup WebSocket lama di awal `start()`, tapi tidak punya
pembersihan saat komponen dilepas. Pindah dari `/order` ke Menu Board
meninggalkan `MediaStream` dan `AudioContext` tetap hidup — lampu mikrofon di
tab browser tetap menyala.

WebSocket-nya sendiri sudah aman sejak commit `feat(asr): process last spoken
words when mic is stopped`.

## Catatan cara menguji

Kebocoran koneksi pernah menyamar jadi "ASR tidak jalan": sepuluh WebSocket
mengalir bersamaan, dan karena server ASR hanya punya satu `model_lock`, job
partial selalu basi sebelum sempat dikerjakan. Layar tampak diam padahal
audionya sampai dengan baik.

Kalau gejala serupa muncul lagi, hitung dulu koneksinya di log server sebelum
mencurigai mikrofon atau model.
