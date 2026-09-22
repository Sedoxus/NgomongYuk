import type { MenuListResponse } from '@ngomongyuk/contracts';

/**
 * Sumber katalog menu. Pola sama dengan KitchenRepository: UI tidak pernah
 * memanggil API langsung, sehingga bisa jalan tanpa backend dan tinggal
 * mengganti implementasi saat DB siap.
 */
export interface MenuRepository {
  list(): Promise<MenuListResponse>;
}
