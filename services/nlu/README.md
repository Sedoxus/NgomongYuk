# services/nlu

Natural Language Understanding untuk pemesanan drive-thru: **intent classification**

- **slot filling**. Sekarang berjalan dengan parser rule-based sebagai stub; model
  terlatih menyusul dan akan memakai kontrak yang sama.

```bash
python -m pip install -r requirements.txt
python -m uvicorn nlu.app:app --port 8002 --reload
```

## Memakai model terlatih

Secara bawaan service ini memakai parser rule-based. Untuk memakai model hasil
training, arahkan `NLU_MODEL_DIR` ke folder hasil `training/src/export.py`:

```bash
pip install transformers
pip install torch --index-url https://download.pytorch.org/whl/cpu   # atau cu124 untuk GPU

NLU_MODEL_DIR=/path/ke/nlu-model python -m uvicorn nlu.app:app --port 8002
```

`GET /health` memberitahu mana yang sedang aktif:

```jsonc
{ "status": "ok", "engine": "model", "menu_items": 6, "model": "indobenchmark/indobert-base-p1" }
```

Kalau folder tidak ada atau `torch`/`transformers` belum dipasang, service tetap
hidup dengan parser rule-based — jadi backend tidak pernah kehilangan `/parse`.
Bentuk responsnya identik; yang berbeda hanya `engine` dan `confidence` (model
memberi peluang softmax sungguhan, aturan memberi nilai tetap).

`labels.json` milik model harus memakai 12 intent dan urutan tag BIO yang sama
persis dengan `nlu/labels.py`. Artifact dengan label lama atau susunan berbeda
tidak diaktifkan; service mencatat peringatan dan kembali ke parser rule-based.
Task ini tidak memerlukan training ulang atau checkpoint baru.

Isi folder model: `encoder/`, `heads.pt`, `tokenizer/`, `labels.json`,
`model_card.json`. Ukurannya ~476 MB untuk IndoBERT, jadi tidak disimpan di
git — ambil dari rilis atau minta ke pemilik repo.

## Endpoint

| Endpoint      | Fungsi                                                     |
| ------------- | ---------------------------------------------------------- |
| `GET /health` | `{ status, engine, menu_items }`                           |
| `GET /labels` | Daftar intent, slot, dan tag BIO — satu sumber untuk semua |
| `POST /parse` | `{ text, session_id? }` → hasil parse                      |

```jsonc
// POST /parse  { "text": "saya pesan dua ayam crispy pedas" }
{
  "intent": "add_order",
  "confidence": 0.8,
  "slots": [
    { "type": "quantity", "value": 2, "score": 1.0, "start": 2, "end": 3 },
    {
      "type": "menu",
      "value": "Ayam Crispy",
      "score": 1.0,
      "start": 3,
      "end": 5,
      "display_number": 1,
      "menu_item_id": null,
    },
    { "type": "variant", "value": "pedas", "score": 1.0, "start": 5, "end": 6 },
  ],
  "tags": ["O", "O", "B-quantity", "B-menu", "I-menu", "B-variant"],
  "needs_review": false,
  "engine": "rules",
}
```

`start`/`end` adalah indeks token (`tokens` ikut dikirim), jadi backend bisa
menyorot bagian kalimat yang jadi dasar keputusan. `menu_item_id` masih `null`
sampai service ini membaca menu langsung dari API; `display_number` sudah cukup
untuk mencari item di database.

Backend memakai `intent` sebagai gerbang: intent transaksional langsung ke tool
pemesanan, `recommendation`/`other` diteruskan ke LLM. `needs_review: true`
berarti confidence rendah atau nama menu cocok secara samar — sebaiknya AI
mengonfirmasi ulang ke pelanggan.

Intent `confirm_order`, termasuk jawaban singkat "iya", hanya prediksi NLU;
NestJS tetap harus memastikan phase `awaiting_confirmation` sebelum mengirim
order.

## Unit tests

Jalankan dari folder `services/nlu` setelah mengaktifkan virtual environment:

```powershell
python -m pytest tests -q
```

Jika interpreter yang dipilih belum otomatis menunjuk ke `.venv`, jalankan:

```powershell
.\.venv\Scripts\python.exe -m pytest tests -q
```

## Label

12 intent (`greeting, query_menu, recommendation, add_order, remove_item,
update_quantity, update_note, order_summary, confirm_order, cancel_order,
repeat, other`) dan 5 tipe slot (`menu, quantity, variant, menu_number,
menu_ref`) dalam format BIO. Definisinya di `nlu/labels.py`.

`update_note` adalah intent kanonis untuk mengubah catatan/modifier pesanan
(slot-nya tetap `variant`, misalnya "tanpa es"). Rujukan seperti "yang tadi"
tetap menjadi slot `menu_ref`, bukan intent terpisah. `recommendation` dan
`other` dapat diteruskan ke LLM/read-only flow hanya saat confidence memadai;
`other` ber-confidence rendah atau `needs_review: true` perlu diklarifikasi.

## Menu

`data/menu.json` adalah cermin tabel `menu_items` — nomor, nama, alias, dan
varian harus persis sama dengan database, karena "nomor empat" wajib berarti
barang yang sama di menu board, OCB, dan dapur. Kalau menu di `seed.ts` berubah,
file ini ikut diperbarui.

## Dataset

```bash
python scripts/generate_dataset.py --total 12000 --out data/generated
```

Menghasilkan `train/val/test.jsonl` (80/10/10, stratified per intent) plus
`meta.json`. Tiap baris: `text`, `tokens`, `intent`, `tags`, `noisy`,
`code_mixed`.

Variasi yang dibangkitkan:

- **Ragam lisan** — "nggak jadi", "dong", "aja", bukan bahasa tulis baku.
- **Campur kode** (`--code-mix-rate`) — "i want two krispi", "no ice".
- **Noise ASR** (`--noise-rate`) — salah dengar yang khas ("pedas"→"pedes",
  "empat"→"hempat"), kata terpotong, satu kata pengisi hilang.
- **Cara menyebut menu** — nama resmi, alias, atau nomor ("nomor empat").
- **Rujukan** (`--ref-rate`) — "yang tadi", "yang pertama tadi", "item terakhir".
  Porsinya dijamin minimum karena hanya sebagian template memakainya; tanpa ini
  slot `menu_ref` tenggelam (211 span dari 12.000 kalimat) dan model tidak
  pernah punya cukup contoh untuk mempelajarinya.

Hasil dibangkitkan ulang dari seed, jadi `data/generated/` tidak ikut di-commit.

Untuk laporan, dataset sintetis **tidak cukup**: siapkan 200–300 kalimat uji
yang ditulis/diucapkan manusia sungguhan, supaya evaluasi tidak sekadar menguji
template sendiri.

## Baseline rule-based

```bash
python scripts/eval_rules.py --data data/generated/test.jsonl
```

Hasil pada 12.000 kalimat (seed 42):

| Metrik          | Nilai           |
| --------------- | --------------- |
| Intent accuracy | 0,858           |
| Slot F1         | 0,953           |
| Exact match     | 0,808           |
| Latensi         | 0,10 ms/kalimat |

Per tipe slot:

| Slot        | P     | R     | F1    | n   |
| ----------- | ----- | ----- | ----- | --- |
| menu        | 0,970 | 0,957 | 0,963 | 632 |
| variant     | 0,979 | 0,958 | 0,968 | 191 |
| menu_ref    | 0,994 | 0,898 | 0,944 | 187 |
| quantity    | 0,957 | 0,930 | 0,943 | 556 |
| menu_number | 0,947 | 0,889 | 0,917 | 81  |

Angka ini jadi baseline pembanding model. Kelemahan yang terlihat dari matriks
kesalahan: `add_order` vs `update_quantity` (sama-sama mengandung "tambah"/
"jadi") dan `remove_item` vs `query_menu` — persis ambiguitas yang butuh
konteks, sesuatu yang seharusnya bisa dipecahkan model. Slot sudah tinggi
karena nama menu memang mudah dicocokkan secara leksikal; ruang perbaikan
model ada di intent.
