import type { KitchenEvent, KitchenOrder, OrderStatus } from '@ngomongyuk/contracts';

/**
 * Sumber data papan dapur. UI hanya bicara lewat interface ini, sehingga
 * pindah dari mock ke API/DB cukup mengganti implementasi (lihat index.ts).
 */
export interface KitchenRepository {
  /** Semua order yang sedang aktif di dapur (submitted / preparing / ready). */
  list(): Promise<KitchenOrder[]>;
  /** Ubah status; `version` dipakai server untuk optimistic locking. */
  updateStatus(orderId: string, status: OrderStatus, version: number): Promise<KitchenOrder>;
  /** Realtime: dipanggil setiap ada order baru/berubah. Mengembalikan fungsi unsubscribe. */
  subscribe(onEvent: (event: KitchenEvent) => void, onReconnect?: () => void): () => void;
}
