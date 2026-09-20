# @ngomongyuk/web

Frontend kiosk NgomongYuk — Vite + React 19 + TypeScript + Tailwind v4.

| Route      | Layar                                       |
| ---------- | ------------------------------------------- |
| `/order`   | Menu board + Order Confirmation Board (OCB) |
| `/menu`    | Menu board full-screen                      |
| `/kitchen` | Kitchen Display System (Kanban)             |

- Mode kiosk: tombol di nav, tombol **K**, atau `?kiosk=1`.
- Dev server: port 3000, `/api/*` di-proxy ke NestJS (`VITE_API_URL`, default `http://localhost:3001`).
- Audio ASR dikirim **langsung** ke `services/asr` lewat WebSocket (`VITE_ASR_WS_URL`), tidak lewat API.

## Kitchen Display (`/kitchen`)

Layar dapur gaya KDS/KVS: **hanya tampilan**, tidak ada tombol di layar.

- Grid 2×4, order paling lama di kiri atas; lebih dari 8 order → antre ("n menunggu").
- Header tile berubah warna menurut umur: hijau → kuning (90 dtk) → merah (4 mnt).
- Menghilangkan order yang selesai (bump): **ketuk tile** atau tekan **`1`–`8`** (posisi tile,
  meniru bump bar). **`R`** / tombol "Batalkan" pada toast mengembalikan order terakhir.
- Bunyi "ding" saat order baru masuk. Mode mock: **`N`** menambah order simulasi.

Kode ada di `src/features/kitchen/`. UI tidak bicara ke API secara langsung — semua lewat
`KitchenRepository` (`repository.ts`), sehingga bisa jalan tanpa backend dan tinggal ganti
implementasi saat DB siap.

| `VITE_DATA_SOURCE` | Implementasi            | Keterangan                                                                    |
| ------------------ | ----------------------- | ----------------------------------------------------------------------------- |
| `mock` (default)   | `MockKitchenRepository` | Data in-memory (mirip `prisma/seed.ts`)                                       |
| `http`             | `HttpKitchenRepository` | REST + WebSocket ke NestJS, response divalidasi Zod (`@ngomongyuk/contracts`) |

### Kontrak backend yang dibutuhkan (`packages/contracts/src/kitchen/kitchen.ts`)

| Endpoint                       | Body / Response                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `GET /api/orders/kitchen`      | `KitchenBoardResponse` — order berstatus `submitted`, `preparing`, `ready`                                 |
| `PATCH /api/orders/:id/status` | Body `UpdateOrderStatusRequest` `{ status, version }` → `KitchenOrder`; **409** jika `version` tidak cocok |
| WS `/api/ws/kitchen`           | Pesan JSON `KitchenEvent`: `order.created` / `order.updated` / `order.removed`                             |

Catatan untuk implementasi API:

- `KitchenOrder` = `OrderSummary` + `createdAt`, `confirmedAt`, `items[].displayNumber`
  (join ke `MenuItem.displayNumber`).
- Transisi dari layar dapur: bump → `completed`; undo → kembali ke `submitted`
  (server perlu mengizinkan `completed → submitted` dalam jendela singkat).
