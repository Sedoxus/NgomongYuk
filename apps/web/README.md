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
