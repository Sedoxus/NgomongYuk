import { MenuListResponseSchema, type MenuListResponse } from '@ngomongyuk/contracts';
import type { MenuRepository } from './repository';

export class HttpMenuRepository implements MenuRepository {
  private readonly baseUrl: string;

  constructor(baseUrl: string = import.meta.env.VITE_API_URL ?? '') {
    this.baseUrl = baseUrl;
  }

  async list(): Promise<MenuListResponse> {
    const res = await fetch(`${this.baseUrl}/api/menu`);
    if (!res.ok) throw new Error(`Gagal memuat menu (${res.status})`);
    // Divalidasi terhadap kontrak: lebih baik gagal jelas di sini daripada
    // merender data yang bentuknya menyimpang.
    return MenuListResponseSchema.parse(await res.json());
  }
}
