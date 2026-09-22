import { MenuBoard } from '../features/menu/components/MenuBoard';
import {
  OrderConfirmationBoard,
  type OcbLine,
} from '../features/order/components/OrderConfirmationBoard';

/**
 * Layar titik pemesanan: menu board (kiri) + OCB (kanan).
 *
 * Isi pesanan masih contoh statis — nanti diisi dari hasil NLU lewat WebSocket.
 * Stok juga sementara: tabel stok belum ada di skema, padahal peringatan
 * "sisa 2" adalah pembeda utama produk ini.
 */

const DEMO_STOCK: Record<number, number> = { 4: 2, 5: 0 };

const DEMO_LINES: OcbLine[] = [
  {
    id: 'l1',
    displayNumber: 1,
    quantity: 2,
    name: 'Ayam Crispy',
    note: 'pedas',
    lineTotalRupiah: 36000,
  },
  {
    id: 'l2',
    displayNumber: 4,
    quantity: 3,
    name: 'Chocolate Sundae',
    lineTotalRupiah: 40000,
    warning: 'Stok tinggal 2 — jumlah disesuaikan',
  },
  {
    id: 'l3',
    displayNumber: 2,
    quantity: 1,
    name: 'Es Teh Manis',
    note: 'tanpa es',
    lineTotalRupiah: 6000,
  },
];

export function OrderPage() {
  return (
    <div className="flex h-full bg-canvas">
      <MenuBoard stockByNumber={DEMO_STOCK} />
      <OrderConfirmationBoard
        lines={DEMO_LINES}
        transcript="dua ayam crispy pedas, sama nomor empat tiga, terus es teh manis tanpa es"
        reply="Oke, dua Ayam Crispy pedas dan satu Es Teh Manis tanpa es. Chocolate Sundae tinggal dua, saya masukkan dua ya. Ada tambahan lagi?"
        listening
      />
    </div>
  );
}
