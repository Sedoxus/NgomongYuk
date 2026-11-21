# Skenario Uji Suara

Diperbarui 21 November 2026, setelah perbaikan NLU, training ulang, dan tiga
perbaikan backend.

Dipakai lewat mikrofon di `/order`, atau diketik di kotak **"Input uji untuk
development"** kalau ingin memisahkan kesalahan ASR dari kesalahan pemahaman.

Semua hasil di bawah **sudah diverifikasi** ke layanan yang sedang berjalan,
lewat API sungguhan, bukan dugaan.

Katalog aktif 5 item: **Ayam Crispy**, **Es Teh Manis**, **Paket Nasi Ayam**,
**Cheeseburger**, **Air Mineral**.

---

# Bagian 1 — yang sekarang harus berhasil

Ucapkan apa adanya. Titik dari Whisper, akhiran "-nya", dan partikel "deh"
tidak lagi jadi masalah.

## A. Pesanan dasar

| Ucapkan | Struk |
|---|---|
| `Ayam Crispy lima` | 5× Ayam Crispy |
| `Es Teh Manis satu` | + 1× Es Teh Manis |
| `Saya mau pesan dua ayam crispy` | 2× Ayam Crispy |
| `Dua paket nasi ayam` | 2× Paket Nasi Ayam |
| `Burger satu` | 1× Cheeseburger (lewat alias) |

## B. Akhiran "-nya" dan partikel

Dulu semuanya ditolak. Dua sebab: skor kemiripan turun, dan model membaca
"-nya" sebagai tanda koreksi.

| Ucapkan | Struk |
|---|---|
| `Burgernya dua deh` | 2× Cheeseburger |
| `Ayam Crispynya tiga` | 3× Ayam Crispy |
| `Air Mineralnya satu sih` | 1× Air Mineral |

Perhatikan bedanya dengan kelompok D: **"-nya" + jumlah** berarti pesan baru,
**"-nya" + "jadi"** berarti koreksi. Sistem sekarang membedakan keduanya.

## C. Dua menu dalam satu kalimat

| Ucapkan | Struk |
|---|---|
| `Mau pesan dua ayam crispy pedas sama satu es teh manis` | 2× Ayam Crispy [pedas] **dan** 1× Es Teh Manis |

Dulu es tehnya hilang diam-diam sementara sistem tetap menjawab "sudah
ditambahkan". Perhatikan juga "pedas" menempel ke ayam, bukan ke es teh.

## D. Koreksi dan hapus

Pesan dulu, baru koreksi.

| Urutan | Hasil |
|---|---|
| `Es Teh Manis satu` | 1× Es Teh Manis |
| `Es tehnya jadi tiga` | 3× Es Teh Manis |
| `Es teh manis tidak jadi` | struk kosong |

## E. Satu menu, dua baris — sistem bertanya lalu mendengar jawabannya

Ini yang paling menarik untuk didemokan.

| Urutan | Hasil |
|---|---|
| `Ayam Crispy dua` | 2× Ayam Crispy |
| `Ayam Crispy pedas satu` | 2× Ayam Crispy, 1× Ayam Crispy [pedas] |
| `Ayam Crispy tidak jadi` | **"Ayam Crispy di pesananmu ada 2 macam: biasa atau pedas. Yang mana?"** |
| `Biasa` | baris biasa terhapus, sisa 1× Ayam Crispy [pedas] |

Jawaban "biasa" bukan nama menu dan bukan intent, jadi NLU tidak bisa
memahaminya sendiri. Yang bekerja di sini adalah ingatan percakapan.

Coba juga jalan pintasnya: sebut variannya langsung, `Ayam Crispy pedas tidak
jadi`, tanpa menunggu ditanya.

## F. Mengubah pesanan saat sudah di layar konfirmasi

Dulu semua perubahan di fase ini ditolak dengan "Maaf, aku belum yakin", dan
satu-satunya jalan keluar adalah membatalkan seluruh pesanan.

| Urutan | Hasil |
|---|---|
| `Ayam Crispy dua` | 2× Ayam Crispy |
| `Udah itu aja` | pindah ke tahap **Konfirmasi** |
| `Ayam Crispy tidak jadi` | terhapus, dan otomatis kembali ke tahap Pesan |
| `Air Mineralnya dua` | 2× Air Mineral |
| `Udah itu aja` | kembali ke Konfirmasi |

## G. Menu dan percakapan lain

| Ucapkan | Harapan |
|---|---|
| `Menunya apa aja` | daftar menu dibacakan |
| `Enaknya pesan apa ya` | rekomendasi |
| `Pesanan saya apa aja` | ringkasan struk |
| `Iya, kirim` (saat Konfirmasi) | pesanan masuk ke layar dapur |

---

# Bagian 2 — yang masih gagal

Ini **sengaja** dicantumkan. Catat kalau muncul, karena ketiganya perlu masuk
Bab 7 sebagai keterbatasan yang diketahui, bukan disembunyikan.

## H. Angka yang salah dengar

Ucapkan: `Ayam Crispy jadi tujuh`

Whisper sering memakan huruf h dan menulis **"tuju"**. Kata itu tidak ada di
tabel angka, jadi:

```
intent update_quantity 1.00  needs_review: false
  menu     'Ayam Crispy'  1.00
  quantity 'tuju'         0.50   ← bukan angka
```

Pemahamannya benar, tapi jumlahnya tidak pernah terbaca, dan perintahnya
dibatalkan. Hal yang sama terjadi pada **"lima" → "rima"**.

Penyebabnya di ASR, bukan NLU: `initial_prompt` berisi nama menu tapi **tidak
berisi satu angka pun**, jadi Whisper dibantu mengenali "Ayam Crispy" tetapi
dibiarkan menebak "tujuh".

## I. Menu di luar 5 item

Ucapkan: `Coca-Cola dua`

```
intent add_order 0.82  needs_review: TRUE
  menu     'coca - cola'  0.00   ← tidak ada di katalog
  quantity 2              1.00
```

Database hanya berisi 5 dari 16 item. Sebelas menu lainnya — Coca-Cola, French
Fries, Chicken Nugget, dan seterusnya — tidak akan pernah dikenali. Perlu seed
ulang database.

## J. Dua perintah dalam satu kalimat

Ucapkan: `Burger lima, eh tiga aja`

```
intent update_quantity 0.99  needs_review: false
  menu     'Cheeseburger'  1.00
  quantity 5               1.00
  quantity 3               1.00
```

Dua jumlah terbaca, tapi backend hanya memakai yang pertama — dan burgernya
belum ada di struk, jadi perintahnya batal. Ini **batas rancangan**: kontrak
NLU memberi satu intent per ucapan, sementara kalimat ini berisi dua perintah
berurutan.

## K. Mikrofon tidak berhenti

Dari `/order`, pindah ke **Menu Board** atau **Kitchen** selagi mikrofon
menyala. Lampu mikrofon di tab browser tetap hidup — `MediaStream` dan
`AudioContext` tidak pernah dilepas.

---

# Cara mencatat

Untuk tiap kasus yang gagal, catat empat hal:

1. kalimat yang kamu ucapkan
2. transkrip yang muncul di layar (teks abu-abu dan teks putih besar)
3. isi panel pemahaman: intent, keyakinan, daftar slot
4. isi struk sesudahnya, dan kalimat balasan sistem

Nomor 2 yang paling sering terlewat, padahal itu yang memisahkan **salah
dengar** dari **salah paham** — dan perbedaan itulah yang menentukan apakah
angka WER nanti bercerita jujur atau menyesatkan.
