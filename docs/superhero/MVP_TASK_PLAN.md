# NgomongYuk — task plan MVP drive-thru voice ordering

> **For agentic workers:** Execute the numbered tasks in order. Use `superpowers:executing-plans` or `superpowers:subagent-driven-development` when implementing; every task must pass its own verification gate before the next task starts.

**Goal:** Build the MVP voice ordering flow for an Indonesian drive-thru, from local ASR through intent/slot prediction, Postgres-backed draft/order state, Redis conversation context, response/TTS, and kitchen display.

**Architecture:** Supabase Postgres is the durable source of truth for menu, cart, and recoverable orders. Redis stores only temporary AI context under `voice:session:<session_id>`. NestJS owns validation, transactions, idempotency, order status, and kitchen events; local ASR and NLU services never write order state.

**Tech Stack:** Next.js 16 + React 19, NestJS 11, Prisma 7, Supabase PostgreSQL, Redis, Python FastAPI, local multilingual ASR (candidate: faster-whisper), IndoBERT fine-tuning, SSE for kitchen updates, WSS for audio streaming.

**Spec:** Notion [Drive Thru AI (Final Project DL + SR)](https://app.notion.com/p/3de3013f78a8800a9ef4f89806639c64?pvs=204) plus user-provided [Database ERD](https://app.notion.com/p/Database-ERD-3df7261358088016ad08c6c2a126e065?source=copy_link).

## Global Constraints

- Postgres stores `menu_categories`, `menu_items`, `orders`, `order_items`, and `order_actions`; do not add a second cart table.
- Redis stores temporary context only; it never becomes a second source of items, prices, or totals.
- `order_actions.request_id` is unique and records only successfully applied actions, not transcript/chat history.
- Only an explicit confirmation can move an order to `submitted`; kitchen reads committed orders from Postgres.
- Prices are integer rupiah from `menu_items.price_rupiah`; models, LLM, and frontend never invent prices.
- ASR is local and pretrained for MVP; Deep Learning work fine-tunes IndoBERT for intent and slot extraction.
- MVP excludes payments, cashier, receipts, full inventory, sales reports, multi-role login, external POS, ASR fine-tuning, and LLM fine-tuning.

## Penyesuaian scope web MVP — 4 Oktober 2026

Untuk acceptance implementasi web saat ini, ikuti [Batasan operasional MVP di plan implementasi](web_mvp_implementation_plan.MD#batasan-operasional-mvp--disepakati-4-oktober-2026): satu alur pemesanan aktif dengan request berurutan, harga tetap selama sesi, confirmation memakai phase Redis/status Postgres tanpa mewajibkan `pending_action`, dan belum ada expiry otomatis. Repricing/persetujuan ulang setelah perubahan harga serta hardening retry/concurrency confirmation ditunda; transaction, unique constraint, idempotency, dan guard confirmation tetap wajib.

Checklist `pending_action` dan ringkasan harga baru pada Task 12–13 di bawah tetap menjadi target lanjutan, bukan blocker scope web MVP tersebut. Task 08 di `web_mvp_implementation_plan.MD` diterima untuk lanjut sesuai batasan ini; poin yang ditunda belum dinyatakan terimplementasi.

## File map

- `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`: ERD schema and migration history.
- `apps/api/src/`: NestJS repositories, transaction services, policy/router, SSE, and API controllers.
- `packages/contracts/src/`: shared Zod request/response contracts.
- `services/asr/`: local ASR model loading, WSS streaming, VAD, partial/final events, and SR evaluation scripts.
- `services/nlu/`: IndoBERT inference endpoint and DL training/evaluation artifacts.
- `apps/web/src/app/`: Menu, Voice Ordering, and Kitchen Display UI.
- `infra/`: local Postgres/Redis and reverse-proxy/deployment configuration.

> Urutan eksekusi: kerjakan task bernomor dari atas ke bawah. Checklist di bawah ini adalah rencana, bukan klaim bahwa fiturnya sudah ada.
>
> Status per 18 September 2026: baru base setup monorepo. Belum ada tabel Prisma, migration, shared contract, endpoint domain, model ASR/NLU, atau halaman produk. Task 01 memverifikasi setup yang sudah ada sebelum menambah fitur. Keputusan intent kanonis sudah dikunci (lihat bagian "Daftar intent kanonis"); pemetaan dua matkul dan AI Usage Log (wajib rubrik) sudah dimasukkan.

## Acuan dan batas MVP

- [Page Notion: Drive Thru AI (Final Project DL + SR)](https://app.notion.com/p/3de3013f78a8800a9ef4f89806639c64?pvs=204) adalah acuan fitur dan evaluasi.
- [Child page Notion: Database ERD](https://app.notion.com/p/Database-ERD-3df7261358088016ad08c6c2a126e065?source=copy_link) adalah acuan schema final yang diberikan user. Isi ERD yang harus diikuti: `menu_categories`, `menu_items`, `orders`, `order_items`, `order_actions`, enum `order_status`, `confirmation_channel`, dan `order_action_type`.
- File arsitektur lokal di luar repo: `../../../architecture-voice-ordering-clear.png`. Gambar ini membantu menentukan batas layanan, tetapi page Notion tetap acuan kebutuhan MVP.
- ERD final menetapkan satu order Postgres per `session_id`. Keranjang utama berada di `orders` + `order_items`; Redis hanya menyimpan ingatan sementara AI dan pointer `order_id`, sehingga tidak ada keranjang kedua yang bisa berbeda.
- Tiga halaman: Menu, Voice Ordering, Kitchen Display. Dua alur demo: rekomendasi menu manis dan order dua ayam crispy sampai konfirmasi serta tampil di kitchen.
- Tidak masuk MVP: pembayaran, kasir, struk, stok penuh, laporan penjualan, login multi-role, POS eksternal, fine-tuning ASR, dan fine-tuning LLM.

**Aturan arsitektur:** browser mengirim audio ke ASR lokal lewat WSS; hanya final transcript yang memicu aksi order. Redis membuat dan menyimpan `voice:session:<session_id>` untuk context sementara. NestJS memiliki state order, validasi menu/harga/ketersediaan, serta satu-satunya jalur penulisan ke Supabase Postgres. NLU mengembalikan intent/slot/confidence tanpa akses DB. LLM mendapat teks dan tool menu terbatas, tidak boleh menulis harga atau order langsung. TTS menerima response text setelah keputusan backend selesai. Kitchen membaca order `submitted` dari Postgres melalui API/SSE dan dapat memuat ulang data dari DB.

**Label matkul:** [SR] = Speech Recognition, [DL] = Deep Learning, [APP] = integrasi aplikasi. Task [SR]/[DL] harus menghasilkan artefak evaluasi yang bisa dipakai di laporan matkul, bukan hanya endpoint yang hidup.

## Pemetaan dua matkul (satu proyek, dua laporan)

Proyek ini adalah satu sistem untuk **dua final project** sekaligus. Deliverable tiap matkul dinilai terpisah, tetapi berbagi aplikasi yang sama. Tabel berikut memetakan tiap komponen ke matkul yang menilainya.

| Komponen | Matkul | Deliverable yang dinilai |
| --- | --- | --- |
| Aplikasi real-time ASR lokal (streaming + partial transcript) | **[SR]** COMP6822001 (bobot aplikasi 30%) | Aplikasi bisa dengar suara real-time, partial + final transcript, inference lokal, **tanpa external ASR API** |
| Evaluasi ASR (WER, latency/real-time factor, error analysis) | **[SR]** (eksperimen 20%) | Baseline + minimal 1 kondisi eksperimen (noise/speaker/speed/accent), tabel WER + latency, analisis pola error |
| User testing minimal 5 target user | **[SR]** (analisis 20%) | Data testing 5 user nyata (bukan fiktif), feedback dihubungkan ke evaluasi teknis |
| Fine-tune IndoBERT intent + slot (satu model, dilatih sendiri) | **[DL]** COMP6826001 (konstruksi model 20%) | Model bukan black box: arsitektur, strategi fine-tuning, loss/optimizer/hyperparameter dijelaskan |
| Eksperimen DL (baseline + ≥2 skenario) + training analysis | **[DL]** (workflow 20% + analisis 20%) | Baseline vs ≥2 eksperimen, kurva loss train/val, deteksi overfitting/underfitting, model comparison, confusion matrix, error analysis |
| Real-world suitability (latency inference, ukuran model, trade-off) | **[DL]** (suitability 15%) | Analisis apakah model layak deploy, bukan sekadar akurasi tinggi |
| Alur order Postgres/Redis, menu, cart, confirm, kitchen | **[APP]** shared | Bukan komponen bernilai matkul langsung, tetapi jadi "working system" yang dituntut kedua rubrik |
| **AI Usage Log + AI Usage Declaration** | **[SR]** dan **[DL]** (masing-masing 10%) | Wajib di kedua laporan: tool AI apa, untuk apa, bagaimana output diverifikasi. Dilarang memalsukan hasil eksperimen/WER/user testing |

**Catatan integritas (dari kedua rubrik):** dilarang keras memalsukan hasil training, WER, metrik, dataset, atau user feedback. Semua angka harus dari eksperimen yang benar-benar dijalankan. AI boleh membantu, tetapi tidak menggantikan pemahaman, eksperimen, dan tanggung jawab mahasiswa.

## Daftar intent kanonis (dikunci)

Ini keputusan final yang menutup ambiguitas lama. Dipakai konsisten di Task 02, 19, dan 23.

- **Enum database `order_action_type`** (sesuai ERD, tidak berubah): `add_items`, `remove_item`, `update_quantity`, `update_note`, `confirm_order`. Istilah `update_item` **bukan** enum; hanya alias routing kasar yang backend pecah menjadi `update_quantity` atau `update_note` berdasarkan slot.
- **Daftar 12 label intent NLU** untuk rule-based dan model: `greeting`, `query_menu`, `recommendation`, `add_order`, `remove_item`, `update_quantity`, `update_note`, `order_summary`, `confirm_order`, `cancel_order`, `repeat`, `other`. `recommendation` tetap label khusus untuk permintaan saran; pertanyaan umum/properti menu yang tidak cocok dengan intent lain memakai `other` dan dapat diarahkan ke LLM baca-saja. `other` ber-confidence rendah atau `needs_review=true` meminta klarifikasi.
- **`contextual_followup` bukan label intent tersendiri.** Rujukan seperti “yang tadi/yang pertama” direpresentasikan sebagai slot `menu_ref` dan diselesaikan bersama state percakapan; intent aksi (misalnya `add_order` atau `remove_item`) tetap ditentukan terpisah. `unknown` dan `open_question` bukan label kontrak kanonis; gunakan `other` sesuai aturan di atas.

## Urutan cepat

01–04 fondasi dan keputusan → 05–08 Supabase + menu → 09–15 alur order teks dan kitchen → 16–18 ASR lokal → 19–23 IndoBERT → 24–28 LLM, TTS, UI → 29–32 uji, AI usage log, deployment, handoff.

**Jalur kritis dua demo (jangan dikorbankan kalau waktu mepet):** Task 05→07 (schema + migration + seed) → 09 (menu read) → 10→13 (session, executor, confirm) → 14 (kitchen) → 15 (checkpoint teks) → 16→17 (ASR lokal + streaming/partial) → 21→23 (IndoBERT + serving). Task lain memperkaya nilai matkul tetapi bukan penghalang demo inti.

**Jalur independen [SR] (bisa dikerjakan tanpa database):** Task 04 → 16 → 17 → 18. Cukup untuk mencapai "ASR bisa dengar + partial + final transcript" tanpa menyentuh migrasi tabel, intent, atau routing.

## Kontrak ERD yang wajib dipertahankan

| Entitas | Kontrak implementasi |
| --- | --- |
| `menu_categories` | `id uuid` PK, `name varchar(120)` unique, `sort_order int` default 0, `is_active boolean` default true. Kategori nonaktif tidak ditampilkan. |
| `menu_items` | `category_id` wajib ke kategori, `display_number` unique, `price_rupiah bigint`, `aliases jsonb`, `tags jsonb`, `is_special`, `is_available`, `image_url`, `created_at`, `updated_at`. Menu lama tidak dihapus saat habis; ubah `is_available=false`. |
| `orders` | Tepat satu row per `session_id` (`unique`). Dibuat ketika item pertama berhasil ditambah, default `draft`; menyimpan `order_number` nullable/unique, `status`, `total_amount_rupiah`, `version`, `confirmed_via`, `confirmed_at`, dan timestamp. |
| `order_items` | Snapshot nama dan harga (`item_name_snapshot`, `unit_price_rupiah`) plus `quantity`, `modifier_notes`, `line_total_rupiah`. Harga/total dihitung NestJS, bukan model. FK menu tidak boleh menghapus riwayat order. |
| `order_actions` | Hanya aksi yang berhasil diterapkan. `request_id` unique adalah idempotency key; `payload` berisi ID menu/jumlah/catatan, bukan transcript atau log chat. Aksi: `add_items`, `remove_item`, `update_quantity`, `update_note`, `confirm_order`. |
| Redis `voice:session:<session_id>` | Context sementara: `schema_version`, `order_id`, `phase`, `last_recommendations`, `last_mentioned_item_id`, `pending_action`, `recent_turns`, `last_processed_request_id`, `draft_version`. Redis tidak menyimpan salinan items/total sebagai sumber kebenaran. |

Status order yang valid: `draft → awaiting_confirmation → submitted → preparing → ready → completed`; dari draft/awaiting confirmation dapat menjadi `cancelled`, dan draft yang terlalu lama dapat menjadi `expired`. `submitted` dibuat setelah konfirmasi eksplisit dan `order_number` diterbitkan.

## Fase A — kunci fondasi sebelum mengubah database

### 01. Verifikasi base setup monorepo [APP]

- [ ] Dari root repo jalankan `npm run setup`, `npm run typecheck`, dan `npm run test`; catat kegagalan baseline tanpa menganggap starter code sebagai fitur yang selesai.
- [ ] Isi file `.env` lokal dari `.env.example` tanpa memasukkan kredensial ke git. Hidupkan web/API, lalu dua FastAPI service dan cek endpoint health masing-masing.
- [ ] Perbarui `README.md` hanya jika perintah setup yang benar berbeda dari dokumen saat ini.
- **Selesai jika:** keempat bagian (web, API, ASR, NLU) bisa dijalankan dari mesin pengembangan dan hasil baseline tercatat. Tidak ada kebutuhan database bisnis pada task ini.

### 02. Kunci scope, ERD, dan aturan data [APP] — **sebagian selesai; gerbang sebelum Task 05**

- [x] Petakan ERD final ke `menu_categories`, `menu_items`, `orders`, `order_items`, dan `order_actions`, termasuk semua enum, FK, unique key, nullable field, dan indeks `(status, created_at)` yang diberikan.
- [x] Tetapkan 12 label intent NLU kanonis (lihat bagian "Daftar intent kanonis" di atas). Enum DB `order_action_type` memakai `update_quantity` dan `update_note`; `update_item` hanya alias routing, bukan enum. Pertanyaan umum masuk `other`; rujukan percakapan memakai slot `menu_ref` + resolver, bukan intent `contextual_followup`.
- [x] Tetapkan aturan sumber data: Postgres menyimpan menu + keranjang + order yang dapat dipulihkan; Redis menyimpan context sementara AI. `order_actions` bukan log chat dan `recent_turns` bukan keranjang.
- [ ] Tulis contoh input/output untuk dua demo, koreksi, pembatalan, referensi “yang pertama/terakhir”, konfirmasi eksplisit, dan retry dengan `request_id` yang sama. **(Blocker terakhir Task 02 — belum ditulis.)**
- **Selesai jika:** schema Prisma bisa diturunkan langsung dari tabel di atas tanpa menambah tabel `cart`, `conversation_messages`, atau `turns` yang tidak ada di ERD, dan contoh I/O dua demo sudah tertulis. **Status: keputusan intent & aturan data sudah dikunci; hanya contoh I/O yang belum, sehingga gerbang ke Task 05 hampir lolos.**

### 03. Catat kontrak antarlayanan dan target demo [APP]

- [ ] Tetapkan peran port dan jalur: web 3000, API 3001, ASR 8001, NLU 8002 sesuai repo. Tentukan URL publik WSS/HTTPS dan URL internal service untuk deployment.
- [ ] Definisikan `session_id` yang dibuat Redis saat membuka voice ordering, `order_id` yang dikembalikan setelah aksi pertama berhasil, `turn_id` untuk event audio, dan `request_id` yang dibuat per perintah mutasi/konfirmasi. `request_id` yang sama harus aman di-retry karena diproteksi unique oleh `order_actions`.
- [ ] Definisikan bentuk `NluPrediction` (intent, confidence, slots), `OrderSummary` yang dibaca dari Postgres, `RedisSessionContext`, dan `KitchenEvent`, termasuk error eksplisit untuk item ambigu/tidak tersedia.
- [ ] Tetapkan target latency dan mutu setelah pengukuran baseline Task 18/22; jangan memilih angka kelulusan secara spekulatif.
- **Selesai jika:** satu dokumen kontrak ringkas menjawab siapa mengirim data apa, kapan, dan siapa sumber kebenaran.

### 04. Smoke test model dan perangkat yang tersedia [SR][DL]

- [ ] Catat CPU/GPU/RAM mesin demo, durasi contoh utterance, dan kondisi jaringan. Siapkan sample audio Bahasa Indonesia berisi nama menu dan sample kalimat berlabel intent/slot.
- [ ] Buat virtual environment Python masing-masing service. Uji inferensi lokal kandidat ASR multilingual, misalnya faster-whisper, dengan bahasa Indonesia; uji load tokenizer/model `indobenchmark/indobert-base-p1` untuk NLU. Ini hanya tes kelayakan memori/waktu, belum training.
- [ ] Pilih ukuran checkpoint ASR yang berjalan di perangkat demo dan simpan nama model, versi, checksum/revisi, serta lisensinya di konfigurasi. Jangan commit bobot model.
- **Selesai jika:** kedua model dapat dimuat di perangkat target dan biaya/latency awal diketahui; jika tidak, pilih checkpoint lebih kecil sebelum desain streaming dilanjutkan.

## Fase B — Supabase, Prisma, dan menu

### 05. Turunkan ERD menjadi schema Prisma [APP] — bergantung pada 02

- [ ] Isi `apps/api/prisma/schema.prisma` dengan tepat lima model: `MenuCategory`, `MenuItem`, `Order`, `OrderItem`, `OrderAction`. Gunakan `@map`/`@@map` agar nama tabel SQL tetap persis snake_case dari ERD.
- [ ] Tambahkan enum Prisma `OrderStatus`, `ConfirmationChannel`, dan `OrderActionType` dengan nilai persis: `draft`, `awaiting_confirmation`, `submitted`, `preparing`, `ready`, `completed`, `cancelled`, `expired`; `voice`, `button`; `add_items`, `remove_item`, `update_quantity`, `update_note`, `confirm_order`.
- [ ] Modelkan `orders.session_id` sebagai `@unique`, `orders.order_number` nullable + `@unique`, `orders.version` default 1, `total_amount_rupiah` default 0, `confirmed_via`/`confirmed_at` nullable, dan `@@index([status, created_at])`.
- [ ] Modelkan snapshot `order_items.item_name_snapshot`, `unit_price_rupiah`, `quantity`, `modifier_notes`, dan `line_total_rupiah`; gunakan relasi `MenuItem -> OrderItem` dengan `onDelete: Restrict` agar row menu lama tidak menghilangkan riwayat order.
- [ ] Modelkan `order_actions.request_id` sebagai `@unique`; `payload` adalah `Json?` dan tidak boleh menerima transcript. Gunakan FK `MenuItem.category_id`, `OrderItem.order_id/menu_item_id`, dan `OrderAction.order_id` sesuai DBML.
- **Selesai jika:** generated Prisma schema memiliki tepat lima tabel bisnis di atas, tanpa tabel keranjang atau transcript tambahan, dan `prisma validate` lulus.

### 06. Siapkan koneksi Supabase yang aman [APP]

- [ ] Siapkan PostgreSQL lokal untuk membuat/menguji migration (file `infra/docker-compose.yml` saat ini kosong). Buat project Supabase dev dan ambil URL koneksi dari dashboard. Simpan `DATABASE_URL` untuk runtime API dan `DIRECT_URL` untuk Prisma CLI/migration; periksa apakah jaringan mesin perlu session pooler IPv4 sebagai pengganti direct endpoint.
- [ ] Ubah `apps/api/prisma.config.ts` agar migration memakai `DIRECT_URL`; saat ini file itu menunjuk `DATABASE_URL`, sementara `.env.example` sudah memiliki kedua variabel.
- [ ] Browser tidak diberi kredensial DB atau service-role key; operasi domain tetap melalui NestJS. Tentukan hak akses DB dan backup yang sesuai lingkungan demo.
- **Selesai jika:** API dan Prisma CLI tersambung menggunakan URL yang benar tanpa rahasia masuk ke repo.

### 07. Buat migration awal dan seed menu [APP] — bergantung pada 05–06

- [ ] Buat migration terhadap PostgreSQL lokal dengan `prisma migrate dev --name init_mvp`, review SQL yang dihasilkan memastikan hanya lima tabel bisnis + tiga enum ERD yang dibuat, lalu commit schema dan folder `apps/api/prisma/migrations`.
- [ ] Verifikasi host target dan jalankan `prisma migrate deploy` ke Supabase dev, bukan mengedit tabel manual di dashboard. Jalankan `prisma generate` secara eksplisit setelah schema/migration berubah.
- [ ] Buat seed menu deterministik di `menu_categories` dan `menu_items`: kategori Makanan/Minuman/Dessert, Ayam Crispy dengan harga 18000, serta Mango Yogurt/Chocolate Sundae/Strawberry Pie/Banana Smoothie dengan tags manis. Seed memakai `upsert` pada nama kategori dan `display_number`, aman dijalankan ulang tanpa menggandakan baris.
- [ ] Uji query baca menu dan rollback/restore dev pada database kosong sebelum menaruh data penting.
- **Selesai jika:** database kosong dapat dibangun ulang dari migration + seed; harga rupiah, alias/tag JSON, `is_available`, `is_special`, dan constraint ERD bisa dibaca lewat query Prisma.

### 08. Isi shared contracts dan validasi batas layanan [APP]

- [ ] Tambahkan Zod schema di `packages/contracts/src` untuk menu, session/turn, NLU result, draft, confirmed order, dan kitchen event; ekspor dari `index.ts`.
- [ ] Pisahkan DTO publik browser dari DTO internal ASR/NLU. ID, quantity positif, confidence 0–1, dan status diparsing di batas API.
- [ ] Tambahkan pengujian kontrak untuk payload valid dan invalid; gunakan kontrak yang sama di web dan API.
- **Selesai jika:** web/API build dan payload salah ditolak dengan error terstruktur.

### 09. Implementasi katalog menu read-only [APP]

- [ ] Buat repository/service/controller menu di NestJS untuk daftar, detail, filter kategori/rasa/spesial, dan ketersediaan.
- [ ] Query selalu dari Supabase Postgres lewat Prisma; satu sumber harga, tidak ada harga hard-coded di UI atau LLM.
- [ ] Uji filter “manis”, item tak tersedia, dan respons saat DB gagal.
- **Selesai jika:** menu seed dapat dibaca melalui API dan menjadi dasar baik untuk halaman Menu maupun tool rekomendasi.

## Fase C — alur order teks yang benar dulu

### 10. Buat session Redis dan order lazy-create [APP]

- [ ] Tambahkan `POST /sessions` untuk membuat `session_id` di Redis dengan key `voice:session:<session_id>` dan schema context versi 1; jangan membuat row `orders` sebelum item pertama berhasil ditambah.
- [ ] Tambahkan handler final transcript yang menerima `session_id`, `turn_id`, `request_id` bila ada aksi, dan teks final. Simpan teks hanya di `recent_turns` Redis; tidak membuat tabel transcript atau menaruh teks ke `order_actions.payload`.
- [ ] Saat aksi pertama berhasil, buat satu `orders` berstatus `draft`, simpan `order_id` ke Redis, lalu semua perubahan berikutnya membaca keranjang dari `orders` + `order_items`.
- [ ] Partial transcript hanya event UI. Retry perintah memakai `request_id` yang sama dan diselesaikan oleh executor/order_actions, bukan oleh `turn_id`.
- **Selesai jika:** session baru hanya punya Redis context; item pertama membuat tepat satu order Postgres; retry request yang sama tidak menggandakan mutasi.

### 11. Buat executor order deterministik dan `order_actions` [APP]

- [ ] Implementasikan operasi: `search_menu`, `get_specials`, `add_items`, `remove_item`, `update_quantity`, `update_note`, `get_order_summary`, `confirm_order`. Semua mutasi memakai `request_id` dan transaksi NestJS.
- [ ] Untuk mutasi, ambil lock order berdasarkan `order_id`, cek `orders.version`, validasi menu `is_available`, baca `price_rupiah` dari Postgres, buat/update `order_items` snapshot, hitung setiap `line_total_rupiah`, total order, naikkan `version`, dan insert `order_actions` hanya setelah perubahan berhasil.
- [ ] Jika `request_id` sudah ada, kembalikan hasil aksi sebelumnya. Jika request baru gagal validasi, jangan insert `order_actions` karena tabel itu hanya menyimpan aksi yang berhasil diterapkan.
- [ ] Uji quantity tidak valid, item tak dikenal, item habis, alias `crispy/krispi`, nomor `display_number`, modifier “tanpa es”, pembatalan satu item, dan kosongkan seluruh draft.
- **Selesai jika:** alur “dua ayam crispy” menghasilkan satu order draft, satu/tidak lebih row action sukses, item snapshot dan total benar, serta retry tidak menambah dua kali.

### 12. Implementasi Redis state machine dan context resolver [APP]

- [ ] Simpan key `voice:session:<session_id>` dengan `schema_version`, `order_id`, `phase`, `last_recommendations` berurutan, `last_mentioned_item_id`, `pending_action`, `recent_turns`, `last_processed_request_id`, dan `draft_version`.
- [ ] Jangan menyimpan `items`, `unit_price`, atau `total` sebagai keranjang kedua di Redis. Saat UI meminta ringkasan, baca `orders`/`order_items` dari Postgres dan gunakan Redis hanya untuk referensi percakapan.
- [ ] Resolve “yang pertama/terakhir/tadi” dan “tambah satu lagi” hanya ketika rujukannya tunggal; jika ambigu, minta klarifikasi. “Iya” di luar phase konfirmasi tidak boleh mengirim order.
- [ ] Koreksi seperti “iya, tapi colanya tanpa es” harus kembali ke pengumpulan order dan membatalkan konfirmasi lama.
- [ ] Sinkronkan `draft_version` Redis setelah response sukses; jika berbeda dengan `orders.version`, refetch Postgres sebelum memproses context berikutnya.
- **Selesai jika:** skenario referensi, koreksi, repeat, cancel, Redis restart, dan stale `draft_version` lulus lewat input teks tanpa kehilangan keranjang Postgres.

### 13. Konfirmasi dan commit order secara atomik [APP]

- [ ] Buat endpoint ringkasan yang mengembalikan data dari Postgres. Saat ringkasan siap, transisikan `orders.status` dari `draft` ke `awaiting_confirmation` dan simpan `pending_action` di Redis, bukan membuat row cart baru.
- [ ] Untuk `confirm_order`, gunakan satu transaksi + lock order: pastikan status `awaiting_confirmation`, validasi ulang ketersediaan dan harga menu, dan jika berubah batalkan konfirmasi lalu kembalikan ringkasan baru untuk persetujuan ulang.
- [ ] Jika valid, insert `order_actions(action_type=confirm_order, request_id=...)`, buat `order_number` unik, set `confirmed_via` (`voice`/`button`), set `confirmed_at`, ubah status ke `submitted`, naikkan `version`, dan commit atomik.
- [ ] Uji klik ganda, request voice/button dengan `request_id` sama, konfirmasi setelah cancel/expired, dua request serentak, dan order yang sudah submitted; maksimal satu `confirm_order` berhasil.
- **Selesai jika:** order punya nomor kitchen, total terverifikasi dari snapshot, `confirmed_via` terisi, dan retry konfirmasi tidak membuat order kedua.

### 14. Kitchen API dan notifikasi SSE [APP]

- [ ] Sediakan daftar order aktif untuk status `submitted`, `preparing`, `ready`, dan `completed`; gunakan nama enum ERD yang diberikan.
- [ ] Update status kitchen hanya melalui transisi `submitted → preparing → ready → completed`; batalkan atau expire hanya melalui policy yang sesuai. Validasi transisi agar status tidak mundur sembarangan.
- [ ] Emit event SSE setelah commit berhasil. Saat SSE putus/tersambung lagi, kitchen mengambil ulang daftar aktif dari DB.
- [ ] Event membawa `order_id`, `order_number`, status, version, item snapshot, dan total yang dibaca dari Postgres. Uji reconnect dan event ganda; tampilan tidak menggandakan order.
- **Selesai jika:** order terkonfirmasi muncul di kitchen dan statusnya bertahan setelah refresh.

### 15. Checkpoint demo teks end-to-end [APP]

- [ ] Sediakan input teks sementara di halaman Voice Ordering atau harness dev untuk menjalankan semua endpoint tanpa ASR/NLU.
- [ ] Demonstrasikan: Redis session → menu tersedia → `add_items` membuat `orders` draft + `order_items` + `order_actions` → ringkasan membaca Postgres → `confirm_order` membuat nomor order → kitchen; lalu batal, Redis restart, retry request, dan harga berubah.
- [ ] Perbaiki alur backend sebelum lanjut ke suara. Checkpoint ini memisahkan bug order dari bug model.
- **Selesai jika:** skenario inti berjalan end-to-end dengan input teks, keranjang dapat dipulihkan dari Postgres setelah Redis dikosongkan, dan tidak ada path yang mengirim order sebelum konfirmasi.

## Fase D — Speech Recognition lokal

### 16. Siapkan service/model ASR [SR]

- [ ] Tambah dependency dan konfigurasi ASR ke `services/asr`; load checkpoint lokal saat startup, expose health/readiness terpisah, dan catat model/version/device.
- [ ] Normalisasi audio browser menjadi format sample rate/channel yang diterima model; batasi panjang sesi, ukuran chunk, dan kondisi silence.
- [ ] Uji satu file audio menu Bahasa Indonesia secara lokal tanpa panggilan API speech eksternal.
- **Selesai jika:** suara contoh menjadi final transcript di service ASR dan model tidak diunduh ulang setiap request.

### 17. Audio streaming, partial, final, dan turn ID [SR]

- [ ] Buka WSS dari browser ke ASR melalui proxy; kirim chunk audio dan kembalikan event `partial` yang boleh direvisi, lalu satu `final` saat VAD/end-of-utterance.
- [ ] Bedakan incremental decoding dari klaim streaming native model. Partial hanya tampilan; final diberi `turn_id` dan dikirim sekali ke API.
- [ ] Tangani disconnect, no speech, mic permission, audio terlalu panjang, dan user bicara saat TTS sedang bermain (hentikan playback).
- **Selesai jika:** user melihat teks saat bicara, lalu tepat satu final turn diproses menjadi respons.

### 18. Evaluasi ASR untuk matkul [SR]

- [ ] Kumpulkan audio + transcript referensi berizin dengan variasi pembicara, nama menu, kondisi tenang, dan background noise. Catat provenance dan split pengujian.
- [ ] Ukur WER dengan normalisasi teks yang didokumentasikan; ukur latency partial pertama, final, dan durasi ujaran. Sajikan hasil per kondisi dan contoh error penting.
- [ ] Lakukan uji minimal lima target user sesuai page Notion; simpan feedback dan temuan yang bisa ditindaklanjuti.
- **Artefak matkul:** manifest dataset audio, script evaluasi, tabel WER/latency, analisis noise/speaker, dan ringkasan user testing.
- **Selesai jika:** hasil dapat direproduksi dari audio referensi dan konfigurasi model yang dibekukan.

## Fase E — model Deep Learning intent + slot

### 19. Finalisasi label dan dataset teks [DL]

- [ ] Pakai 12 label kanonis yang sudah dikunci (lihat bagian "Daftar intent kanonis"): `greeting`, `query_menu`, `recommendation`, `add_order`, `remove_item`, `update_quantity`, `update_note`, `order_summary`, `confirm_order`, `cancel_order`, `repeat`, `other`. `recommendation` tetap label khusus; pertanyaan umum/properti menu dan fallback yang aman memakai `other`, yang dapat diarahkan ke LLM baca-saja bila confidence cukup. Jangan melatih `open_question`, `contextual_followup`, atau `unknown` sebagai label terpisah; representasikan rujukan dengan slot `menu_ref` dan selesaikan dengan resolver/state. `update_quantity` dan `update_note` tetap label terpisah, bukan satu `update_item`.
- [ ] Tetapkan span/BIO untuk slot yang benar-benar dipelajari model (misalnya menu, quantity, variant, taste, ordinal). Normalisasi “dua” → 2, menu alias → menu ID, dan referensi kontekstual dilakukan setelah prediksi oleh resolver.
- [ ] Kumpulkan variasi tuturan Indonesia, negasi/koreksi, typo, dan transcript ASR nyata. Pisah train/validation/test berdasarkan template/parafrase agar kalimat hampir sama tidak bocor ke test.
- **Artefak matkul:** guideline anotasi, dataset berversi, statistik label, dan contoh ambigu.
- **Selesai jika:** satu annotator lain dapat memberi label contoh baru dengan aturan yang sama.

### 20. Bangun baseline NLU sederhana [DL]

- [ ] Jalankan baseline yang mudah dijelaskan (misalnya aturan/keyword untuk intent dan slot) pada test split tetap; simpan prediksi dan error.
- [ ] Ukur intent accuracy + macro F1, slot/entity F1, dan exact order match. Definisikan exact match sebagai intent aksi + menu ID + quantity + variant benar sekaligus.
- **Artefak matkul:** tabel baseline dan confusion/error list yang menjadi pembanding eksperimen IndoBERT.
- **Selesai jika:** metrik baseline bisa dihitung ulang tanpa UI/backend.

### 21. Fine-tune IndoBERT untuk intent dan slot [DL]

- [ ] Gunakan checkpoint IndoBERT yang lolos Task 04. Implementasikan intent classification dan token classification/slot extraction dengan pemetaan subword label yang konsisten.
- [ ] Simpan seed, versi dataset, hyperparameter, checkpoint terbaik berdasarkan validation, label map, tokenizer, dan script training. Model output harus berupa JSON intent, confidence, serta slot mentah.
- [ ] Jangan gunakan test split untuk memilih epoch/hyperparameter. Bobot besar disimpan di artifact storage, bukan git.
- **Artefak matkul:** training script, konfigurasi, log kurva loss/metric, checkpoint, dan model card singkat.
- **Selesai jika:** checkpoint fine-tuned mengeluarkan prediksi untuk kalimat demo pada mesin inferensi.

### 22. Jalankan eksperimen dan evaluasi Deep Learning [DL]

- [ ] Bandingkan minimal baseline, IndoBERT pada transcript bersih, dan IndoBERT pada transcript dengan error ASR; tambahkan eksperimen hyperparameter/model pembanding bila dibutuhkan rubrik.
- [ ] Laporkan intent accuracy/macro F1 per kelas, slot F1, exact order match, latency inferensi, dan contoh gagal seperti “yang pertama” atau koreksi.
- [ ] Tetapkan threshold confidence dari validation; bila rendah/ambigu, sistem meminta klarifikasi dan tidak menjalankan tool mutasi.
- **Artefak matkul:** tabel eksperimen, confusion matrix, analisis error, serta alasan threshold/model terpilih.
- **Selesai jika:** hasil evaluasi dapat diulang dari dataset + checkpoint yang tercatat.

### 23. Layani model NLU dan hubungkan ke policy backend [DL][APP]

- [ ] Tambah `POST /predict` di `services/nlu` dengan validasi request/response dan readiness model; backend memberi final transcript dan menerima prediction.
- [ ] Router NestJS memetakan intent order ke executor, `recommendation` dan `other` ber-confidence cukup ke jalur LLM baca-saja, serta `greeting`/`repeat`/status ke template. Rujukan `menu_ref` diselesaikan bersama resolver + state; `other` ber-confidence rendah atau `needs_review=true` meminta klarifikasi.
- [ ] Timeout, JSON salah, slot tidak lengkap, atau confidence rendah harus menghasilkan klarifikasi/fallback, bukan mutasi order.
- **Selesai jika:** dua demo lewat NLU asli dan aksi tetap diblokir saat prediksi tidak valid.

## Fase F — respons natural, audio keluar, dan tiga halaman MVP

### 24. LLM untuk pertanyaan bebas dengan tool terbatas [APP]

- [ ] Implementasikan adapter provider berisi hanya teks, Redis context ringkas, dan hasil tool. Tool yang dipanggil LLM dalam MVP bersifat baca saja: `search_menu`, `get_specials`, `get_order_summary`; tool mutasi tetap dipanggil policy/executor NestJS dengan `request_id` dan `order_actions`.
- [ ] Validasi argumen tool dan batasi jumlah call/timeout. Harga dan ketersediaan hanya dari backend; jangan kirim kredensial DB ke provider.
- [ ] Uji “mau yang manis-manis”, “yang pertama satu”, timeout provider, dan respons rusak. Simpan ranking rekomendasi untuk context resolver.
- **Selesai jika:** rekomendasi memakai menu aktual dan tetap aman ketika provider gagal.

### 25. TTS adapter dan respons template [APP]

- [ ] Definisikan response text final dari template untuk status/order dan LLM untuk pertanyaan bebas; baru setelah itu kirim ke TTS.
- [ ] Pasang adapter TTS yang dapat diganti, batasi input/timeout, dan kembalikan teks tetap terlihat jika audio gagal.
- [ ] Di browser, playback bisa dihentikan saat microphone menangkap ujaran baru.
- **Selesai jika:** respons dua demo terdengar, tersedia sebagai teks, dan kegagalan TTS tidak mengulang aksi order.

### 26. Halaman Menu [APP]

- [ ] Ganti starter `apps/web/src/app/page.tsx` dengan navigasi tiga halaman; halaman Menu membaca API katalog, menampilkan nama, harga, kategori, atribut, spesial, dan ketersediaan.
- [ ] Tampilkan loading/error/empty state; tidak ada data harga palsu di frontend.
- **Selesai jika:** menu seed tampil konsisten dengan Supabase.

### 27. Halaman Voice Ordering [APP]

- [ ] Tampilkan izin mic, listening state, partial dan final transcript yang dibedakan, response text/audio, draft order, harga/total, dan tombol konfirmasi.
- [ ] Saat menunggu klarifikasi atau konfirmasi, tampilkan state yang eksplisit. Disabled-kan konfirmasi saat draft kosong atau total berubah dan belum dibacakan ulang.
- [ ] Ringkasan dan keranjang selalu diambil dari API Postgres; Redis context hanya memengaruhi referensi percakapan. Tombol konfirmasi menghasilkan `request_id` baru dan memilih `confirmed_via=button`.
- [ ] Sediakan input teks debug yang bisa disembunyikan untuk membedakan masalah ASR vs order saat demo.
- **Selesai jika:** user dapat menjalankan kedua alur demo dari browser tanpa melihat log server.

### 28. Halaman Kitchen Display [APP]

- [ ] Tampilkan nomor order, item/quantity/modifier notes, total, serta status submitted/preparing/ready/completed. Sambungkan SSE dan refetch daftar aktif saat reconnect.
- [ ] Tampilkan error/reconnect state; update status lewat API yang memvalidasi transisi.
- **Selesai jika:** satu order hasil voice muncul sekali dan bisa diproses sampai ready.

## Fase G — verifikasi final dan penyerahan

### 29. Uji integrasi, keamanan alur, dan regresi [APP]

- [ ] Jalankan automated test untuk kontrak, menu/price, state machine, idempotensi, confirmation transaction, NLU fallback, dan kitchen reconnect.
- [ ] Jalankan script E2E dua workflow Notion serta kasus: partial berubah, final ganda, “iya” tanpa pending confirmation, koreksi setelah “iya”, menu habis, harga berubah, LLM/TTS timeout, dan user menyela TTS.
- [ ] Ukur latency tiap tahap (mic→partial, final→NLU, final→respons, confirm→kitchen) dan simpan trace dengan session/turn ID tanpa menyimpan audio mentah sembarangan.
- **Selesai jika:** dua workflow utama lulus dan setiap kasus berisiko punya hasil yang teramati, bukan sekadar status HTTP sukses.

### 30. User testing dan paket laporan dua matkul [SR][DL]

- [ ] Jalankan lima pengguna target pada tugas yang sama; catat keberhasilan order, kesalahan transcript/intent/slot, waktu selesai, dan feedback tanpa mengubah data evaluasi yang sudah dibekukan.
- [ ] Pisahkan hasil SR (WER, noise, speaker, latency, transkrip salah) dari DL (baseline, eksperimen, F1, exact order match, error analysis) dan dari metrik sistem end-to-end.
- [ ] Rekam demo dua alur utama dan satu fallback; tulis batas domain yang jujur.
- **Selesai jika:** laporan/slide dapat menelusuri tiap klaim angka ke dataset, script, dan versi model.

### 31. Deployment MVP dan runbook [APP]

- [ ] Kemas web/API/ASR/NLU untuk satu environment demo. Pasang HTTPS/WSS reverse proxy; set secret via environment manager, bukan file di repo.
- [ ] Jalankan migration dengan `migrate deploy` sebelum menyalakan API, seed hanya data menu demo yang memang diinginkan, cek health/readiness, DB TLS, WSS mic, SSE kitchen, dan endpoint internal.
- [ ] Catat bahwa Postgres adalah sumber pemulihan keranjang/order: prosedur restore memulihkan `orders`, `order_items`, dan `order_actions`; Redis boleh di-flush lalu session dibangun ulang dari `order_id`/Postgres tanpa membuat cart baru.
- [ ] Catat langkah start/stop, backup/restore Supabase, lokasi model artifact, biaya provider LLM/TTS, prosedur fallback ketika service mati, dan cara reset data demo.
- **Selesai jika:** cold start dari instruksi runbook menghasilkan dua workflow demo yang sama di environment target.

### 32. AI Usage Log dan Declaration untuk dua laporan [SR][DL] — **wajib rubrik, bobot 10% tiap matkul**

- [ ] Selama pengerjaan, catat penggunaan AI secara berkelanjutan (jangan direkonstruksi di akhir): tool AI apa, untuk komponen apa, ringkasan prompt/instruksi, output dipakai/tidak, dan bagaimana output diverifikasi secara empiris/teknis.
- [ ] Susun **AI Usage Log** terpisah untuk laporan SR (fokus: arsitektur ASR, debugging streaming, interpretasi WER/error) dan laporan DL (fokus: brainstorming arsitektur, pipeline training, analisis error/eksperimen). Format tabel sesuai contoh di kedua rubrik.
- [ ] Tulis **AI Usage Declaration** di akhir tiap Technical Report sesuai teks yang diminta rubrik; mahasiswa tetap bertanggung jawab atas kode, model, hasil eksperimen, WER, user testing, analisis, dan kesimpulan.
- [ ] Pastikan tidak ada hasil yang dipalsukan: setiap angka (akurasi, F1, WER, latency) dan setiap feedback user harus berasal dari eksperimen/testing yang benar-benar dijalankan. Fabrikasi = pelanggaran integritas akademik serius.
- **Artefak matkul:** AI Usage Log (SR), AI Usage Log (DL), dan dua AI Usage Declaration yang siap ditempel ke masing-masing report.
- **Selesai jika:** kedua laporan punya log + declaration yang bisa ditelusuri ke commit/eksperimen nyata, dan mahasiswa dapat menjelaskan setiap bagian yang dibantu AI saat demo.

## Urutan validasi yang tidak boleh dilompati

1. **ERD → schema → migration**: schema harus berisi lima tabel dan tiga enum ERD; jangan menambah tabel cart/transcript.
2. **Redis session → Postgres order lazy-create**: Redis menyimpan context; `orders` + `order_items` menyimpan keranjang yang bisa dipulihkan.
3. **Menu/price backend → action transaction → draft → confirm**: jangan membuat order final dari output model langsung; setiap aksi berhasil dicatat di `order_actions`.
4. **`request_id` → idempotency**: retry ASR/tombol dengan ID sama mengembalikan hasil lama dan tidak menambah item/mengirim order lagi.
5. **Order teks → ASR → NLU**: alur teks Task 15 harus jalan sebelum menyambungkan model, sehingga sumber kegagalan jelas.
6. **Partial → final**: partial hanya untuk UI; final memicu intent/action setelah final transcript tersedia.
7. **Confirm → commit → SSE kitchen**: kitchen hanya menerima order `submitted` yang sudah committed.
8. **Evaluasi masing-masing → evaluasi end-to-end**: WER bukan bukti intent benar, dan F1 NLU bukan bukti order benar.

## Rujukan teknis untuk task terkait

- [Supabase: koneksi Prisma/Postgres](https://supabase.com/docs/guides/database/prisma) dan [mode koneksi Postgres](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Prisma ORM v7: migration development vs deployment](https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/development-and-production)
- [IndoBERT Base P1 model card](https://huggingface.co/indobenchmark/indobert-base-p1)
- [faster-whisper repository](https://github.com/SYSTRAN/faster-whisper)
