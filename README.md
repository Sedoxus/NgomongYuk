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

## Menjalankan (dev)

### Node (web + api + contracts)

Dari root:

```bash
npm run dev
```

### Python services

Aktifkan venv service yang bersangkutan lalu jalankan (dari dalam folder service):

```bash
# ASR (services/asr)
uvicorn app.main:app --reload --port 8001

# NLU (services/nlu)
uvicorn app.main:app --reload --port 8002
```

Cek service hidup lewat endpoint health: `http://localhost:8001/health` dan
`http://localhost:8002/health`.

### Smoke test pemesanan teks

Dengan API, NLU, Redis, dan database development yang sudah berjalan serta menu
seed tersedia, jalankan dari root repo:

```bash
node scripts/smoke-text-order.mjs
```

Script membuat sesi baru, menambahkan dua Ayam Crispy, meminta ringkasan, lalu
mengonfirmasi pesanan. Ini membuat order berstatus submitted dan tidak
menghapusnya, jadi arahkan hanya ke database development/test. Default API URL
adalah `http://localhost:3001/api`; untuk server remote, atur `API_BASE_URL` dan
secara eksplisit izinkan mutasi dengan `ALLOW_REMOTE_SMOKE=1`.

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
