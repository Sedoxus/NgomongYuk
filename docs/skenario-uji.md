# Skenario Uji — kenapa pesanan tidak masuk

Dipakai lewat kotak **"Input uji untuk development"** di `/order`, atau diucapkan
kalau mikrofon sudah hidup. Semua hasil "nyatanya" di bawah sudah diverifikasi
langsung ke layanan yang sedang berjalan, bukan dugaan.

Katalog yang aktif hanya **5 item**: Ayam Crispy (1), Es Teh Manis (2),
Paket Nasi Ayam (7), Cheeseburger (9), Air Mineral (16).

---

## A. Titik di akhir kalimat

Pasangan ini satu-satunya yang berbeda hanya pada tanda titik. Ketik keduanya
berurutan di sesi yang berbeda.

**A1.** `Ayam Crispy 5`

> Seharusnya: 5 × Ayam Crispy masuk.
> Nyatanya: **benar.** intent `add_order` 99,8%, `needs_review: false`.

**A2.** `Ayam Crispy 5.`

> Seharusnya: sama persis seperti A1.
> Nyatanya: **ditolak, diminta mengulang.** Slot tambahan `menu: "."` skornya
> 0,0, memicu `low_link`, lalu seluruh ucapan ditandai `needs_review: true`.

Satu titik membatalkan ucapan yang pemahamannya 100% benar. Whisper memasang
titik di hampir setiap ucapan, jadi lewat suara yang kena adalah A2, bukan A1.

Sebabnya: [`model_parser.py:180`](../services/nlu/nlu/model_parser.py#L180) dan
[`assistant.service.ts:121`](../apps/api/src/assistant/assistant.service.ts#L121).

---

## B. Dua item dalam satu ucapan

**B1.** `Mau pesan dua ayam crispy pedas sama satu es teh manis`

> Seharusnya: 2 × Ayam Crispy (pedas) **dan** 1 × Es Teh Manis.
> Nyatanya: **hanya 2 × Ayam Crispy.** Es Teh Manis hilang tanpa pemberitahuan,
> dan sistem menjawab *"Oke, sudah ditambahkan."*

NLU-nya sendiri sempurna, kelima slot benar semua:

```
quantity 2 | menu Ayam Crispy | variant pedas | quantity 1 | menu Es Teh Manis
needs_review: false
```

Yang membuang slot kedua adalah backend:
[`assistant.service.ts:463`](../apps/api/src/assistant/assistant.service.ts#L463)
memakai `.find()`, bukan `.filter()`, jadi hanya slot pertama tiap tipe yang
terbaca. Ini **bukan** bug yang bisa ditambal dengan ambang; selama masih
`find()`, dua item dalam satu ucapan mustahil.

Ini yang paling berbahaya buat demo: pelanggan dengar "sudah ditambahkan",
padahal minumannya tidak pernah masuk.

---

## C. Alias yang skornya tanggung

**C1.** Pesan dulu `Es teh manis satu`, lalu ketik `Es tehnya jadi tiga`

> Seharusnya: jumlahnya jadi 3.
> Nyatanya: **diminta mengulang.** Slot `menu: Es Teh Manis` skornya **0,80**,
> di bawah ambang 0,9, jadi `needs_review: true`.

Tidak ada tanda baca di sini. Ini murni ambang fuzzy yang terlalu ketat: "es
tehnya" cocok ke "Es Teh Manis" dengan keyakinan 80%, dan 80% dianggap gagal.

**C2.** Ulangi dengan `Es teh manis jadi tiga` (nama penuh, tanpa akhiran -nya)

> Dugaan: skor 1,0 dan berhasil. Ini pembanding untuk membuktikan bahwa yang
> membedakan cuma skor alias, bukan intentnya.

---

## D. Ralat diri di tengah kalimat

**D1.** `Air mineral 5, eh nggak jadi, air mineralnya 3 aja`

> Seharusnya: satu baris Air Mineral berisi 3.
> Nyatanya: **ditolak.** Dua sebab sekaligus — koma ditandai `menu: ","`
> skor 0,0, dan "air mineralnya" yang kedua skornya 0,88.

**D2.** `Air mineral 5` lalu di ucapan terpisah `Air mineral jadi 3`

> Dugaan: berhasil. Kalau benar, berarti masalahnya memang ralat dalam satu
> ucapan, bukan `update_quantity`-nya.

---

## E. Ubah jumlah untuk item yang belum dipesan

**E1.** Di sesi baru, tanpa memesan apa pun dulu: `Es teh manis jadi tiga`

> Seharusnya: minimal dibalas "Es tehnya belum ada di pesanan".
> Dugaan: **tidak terjadi apa-apa.**
> [`assistant.service.ts:324`](../apps/api/src/assistant/assistant.service.ts#L324)
> menolak kalau baris pesanan yang cocok bukan tepat satu, lalu jatuh ke
> klarifikasi umum.

Pelanggan merasa sudah memesan dan akan mengulang terus.

---

## F. Banyak perintah sekaligus

**F1.** `Burger biasanya, 5, 3, pedes, 2 ga, pedesnya ga jadi, satunya juga pedes lagi deh`

> Dugaan: `needs_review`, keyakinan rendah.

Ini **batas rancangan, bukan bug**. Kontrak NLU memberi satu intent per ucapan,
sementara kalimat ini berisi tiga perintah. Model yang melaporkan dirinya
bingung justru perilaku yang benar, dan layak ditulis begitu di Bab 7.

---

## G. Pembanding sehat

Supaya laporan punya sisi yang berhasil, bukan daftar kegagalan saja.

| Ucapan | Dugaan |
|---|---|
| `Saya mau pesan ayam crispy` | 1 × Ayam Crispy masuk |
| `Ayam krispi dua` | alias + angka kata, 2 × Ayam Crispy |
| `Dua paket nasi ayam` | 2 × Paket Nasi Ayam |
| `Burger satu` | 1 × Cheeseburger lewat alias "burger" |
| `Menunya apa aja?` | daftar menu dibacakan |

---

## Cara mencatat hasilnya

Untuk tiap skenario catat empat hal, karena keempatnya yang nanti dipakai di
Bab 6 dan Bab 7:

1. kalimat persisnya
2. isi panel **"Yang kami pahami"** (intent, keyakinan, daftar slot)
3. apa yang benar-benar masuk ke struk
4. kalimat balasan sistem

Yang paling penting dicatat adalah kasus **B1**: pemahaman benar, balasan
terdengar sukses, isi pesanan salah. Kegagalan diam seperti ini tidak akan
tertangkap WER sama sekali.
