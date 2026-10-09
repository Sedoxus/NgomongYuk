# NgomongYuk

Monorepo untuk NgomongYuk. Terdiri dari:

| Bagian           | Lokasi               | Stack                        | Port (dev) |
| ---------------- | -------------------- | ---------------------------- | ---------- |
| Web              | `apps/web`           | Vite + React 19 + Tailwind 4 | 3000       |
| API              | `apps/api`           | NestJS + Prisma (PostgreSQL) | 3001       |
| Shared contracts | `packages/contracts` | TypeScript + Zod             | -          |
| ASR service      | `services/asr`       | Python + FastAPI             | 8001       |
| NLU service      | `services/nlu`       | Python + FastAPI             | 8002       |

## Prasyarat

- Node.js >= 22
- Python 3.12
- PostgreSQL (untuk API)

## Setup setelah `git clone` / `git pull`

### 1. Bagian Node (web, api, contracts)

Cukup satu perintah dari root:

```bash
npm run setup
```

Script ini akan:

1. `npm install` — pasang semua dependency workspace
2. build package `contracts`
3. generate Prisma Client untuk `apps/api`

### 2. Environment variables

Salin file contoh, lalu isi nilainya (terutama `DATABASE_URL` dan `DIRECT_URL`):

```bash
cp .env.example .env
```

### 3. Python services (ASR & NLU)

Setiap service punya virtual environment sendiri. Jalankan langkah berikut di
**masing-masing** folder (`services/asr` dan `services/nlu`).

**Windows (PowerShell):**

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

**macOS / Linux:**

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Urutan Menjalankan Service (Startup Order)

Untuk menjalankan seluruh ekosistem NgomongYuk secara benar dan bebas error, ikuti urutan startup berikut:

1. **Database & Cache (Postgres + Redis)**
   - Pastikan variabel `DATABASE_URL`, `DIRECT_URL`, dan `REDIS_URL` di file `.env` sudah terisi dengan benar (baik menggunakan Supabase/Upstash cloud atau Docker).
   - Jalankan migration dan seed menu jika database baru:
     ```bash
     npm exec --workspace=@ngomongyuk/api -- prisma migrate deploy
     npm exec --workspace=@ngomongyuk/api -- prisma db seed
     ```

2. **NLU Service (Port 8002)**
   - Masuk ke direktori `services/nlu`, aktifkan venv, lalu jalankan:
     ```bash
     uvicorn nlu.app:app --reload --port 8002
     ```
   - Healthcheck: `http://localhost:8002/health`

3. **ASR Service (Port 8001)**
   - Masuk ke direktori `services/asr`, aktifkan venv, lalu jalankan:
     ```bash
     uvicorn app.main:app --reload --port 8001
     ```
   - Healthcheck: `http://localhost:8001/health`

4. **Node Services (Web + API + Contracts)**
   - Dari root folder:
     ```bash
     npm run dev
     ```
   - Web App: `http://localhost:3000`
   - API Backend: `http://localhost:3001/api/menu`
   - API Swagger Docs: `http://localhost:3001/docs`

---

## Health Check URLs

| Service            | Endpoint                                          | Status Diharapkan                      |
| ------------------ | ------------------------------------------------- | -------------------------------------- |
| Vite Frontend      | `http://localhost:3000`                           | HTTP 200 (Halaman Utama)               |
| NestJS API         | `http://localhost:3001/api/menu`                  | JSON daftar kategori & menu            |
| Swagger Docs       | `http://localhost:3001/docs`                      | Dokumentasi OpenAPI                    |
| ASR Service        | `http://localhost:8001/health`                    | `{"status":"ok","service":"asr",...}`  |
| NLU Service        | `http://localhost:8002/health`                    | `{"status":"ok","engine":"rules",...}` |
| Kitchen SSE Stream | `http://localhost:3001/api/orders/kitchen/events` | Event stream live orders               |

---

## Panduan Demo Drive-Thru (Demo Scripts)

Dua alur percakapan terverifikasi untuk demo tugas akhir:

### Skenario Demo 1: Pemesanan Makanan & Integrasi Kitchen Display Live

1. Buka halaman pelanggan di `http://localhost:3000/order` dan buka halaman dapur di tab terpisah: `http://localhost:3000/kitchen`.
2. Tekan tombol mikrofon pada halaman pelanggan, lalu ucapkan:
   > _"Saya mau dua ayam crispy"_
   > _(Keranjang pesanan terisi 2x Ayam Crispy seharga Rp36.000 dari database)._
3. Lanjutkan dengan meminta ringkasan:
   > _"Itu aja"_
   > _(Asisten merespons ringkasan pesanan dan meminta konfirmasi)._
4. Konfirmasi pesanan lewat suara:
   > _"Iya, kirim"_
   > _(Sesi berpindah ke `submitted`, nomor pesanan dibuat, asisten membaca konfirmasi)._
5. Buka tab `/kitchen`: pesanan otomatis masuk ke display dapur **secara realtime (SSE) tanpa perlu refresh**.
6. Staf dapur dapat mengklik tile pesanan untuk memproses alur status:
   - **Pesanan Masuk** $\to$ **Sedang Dimasak** $\to$ **Siap Disajikan** $\to$ **Selesai (Hilang dari board)**.

### Skenario Demo 2: Rekomendasi Menu & Follow-Up Konteks

1. Di halaman `http://localhost:3000/order`, ucapkan:
   > _"Yang manis apa?"_
   > _(Asisten menyaring menu kategori manis/dessert dan menyebutkan daftarnya)._
2. Lanjutkan dengan memilih urutan menu:
   > _"Yang pertama satu"_
   > _(Sistem menyelesaikan slot `menu_ref: 1` dari memori percakapan Redis dan memasukkan item ke keranjang)._

---

## Pengujian Otomatis (Testing Suite)

Proyek ini dilengkapi pengujian otomatis dari level unit hingga Browser E2E:

| Perintah                                           | Deskripsi                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run test:e2e:web --workspace=@ngomongyuk/web` | **Playwright Browser E2E Test**: Menguji 5 skenario drive-thru secara otomatis |
| `npx playwright test --ui` _(dari `apps/web`)_     | Menjalankan Playwright dalam mode visual interaktif                            |
| `npm run test:e2e --workspace=@ngomongyuk/api`     | **NestJS API E2E Test**: Menguji transaksi DB, concurrency, dan SSE events     |
| `npm run test`                                     | Menjalankan unit tests seluruh monorepo (API, Web, Contracts)                  |
| `npm run typecheck`                                | Validasi TypeScript strict typecheck tanpa emit                                |
| `npm run lint`                                     | ESLint audit untuk seluruh codebase TypeScript                                 |
| `pytest` _(di `services/asr` dan `services/nlu`)_  | Pengujian unit Python untuk ASR pipeline dan NLU rule engine                   |

---

## Script yang tersedia (root)

| Perintah               | Fungsi                                                             |
| ---------------------- | ------------------------------------------------------------------ |
| `npm run setup`        | Install dependency Node + build contracts + generate Prisma Client |
| `npm run dev`          | Jalankan web, api, dan contracts (watch) bersamaan                 |
| `npm run build`        | Build semua workspace Node                                         |
| `npm run lint`         | Lint web + api                                                     |
| `npm run format`       | Format seluruh repo dengan Prettier                                |
| `npm run format:check` | Cek format tanpa mengubah file (dipakai CI)                        |
| `npm run typecheck`    | Type-check semua workspace                                         |
| `npm run test`         | Jalankan test di semua workspace yang punya test                   |
