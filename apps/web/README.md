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

Kode ada di `src/features/kitchen/`. UI tidak bicara ke API secara langsung — semua lewat
`KitchenRepository` (`repository.ts`), sehingga bisa jalan tanpa backend dan tinggal ganti
implementasi saat DB siap.

| `VITE_DATA_SOURCE` | Implementasi            | Keterangan                                                                    |
| ------------------ | ----------------------- | ----------------------------------------------------------------------------- |
| `mock` (default)   | `MockKitchenRepository` | Data in-memory (mirip `prisma/seed.ts`), tombol **+ Simulasi order**          |
| `http`             | `HttpKitchenRepository` | REST + WebSocket ke NestJS, response divalidasi Zod (`@ngomongyuk/contracts`) |

### Kontrak backend yang dibutuhkan (`packages/contracts/src/kitchen/kitchen.ts`)

| Endpoint                       | Body / Response                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/orders/kitchen`      | `KitchenBoardResponse` — order berstatus `submitted`, `preparing`, `ready`                                                      |
| `PATCH /api/orders/:id/status` | Body `UpdateOrderStatusRequest` `{ status, version }` → `KitchenOrder`; **409** jika `version` tidak cocok (optimistic locking) |
| WS `/api/ws/kitchen`           | Pesan JSON `KitchenEvent`: `order.created` / `order.updated` / `order.removed`                                                  |

Catatan untuk implementasi API:

- `KitchenOrder` = `OrderSummary` + `createdAt`, `confirmedAt`, `items[].displayNumber`
  (join ke `MenuItem.displayNumber`), `handledBy` (`ai` \| `staff`, opsional sampai ada kolom
  `orders.handled_by`), `needsReview` (default `false`).
- Transisi status dari UI: `submitted → preparing → ready → completed`
  (`KITCHEN_NEXT_STATUS`). Order yang keluar dari tiga status papan dihapus dari layar.
