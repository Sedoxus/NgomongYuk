import { Controller, Get } from '@nestjs/common';
import { MenuListResponseSchema, type MenuListResponse } from '@ngomongyuk/contracts';
import { MenuService } from './menu.service';

@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  /** GET /menu — daftar kategori aktif beserta item menunya. */
  @Get()
  async getMenu(): Promise<MenuListResponse> {
    const menu = await this.menuService.getMenu();
    // Validasi terhadap kontrak sebelum dikirim: kalau bentuknya menyimpang,
    // kita mau gagal di sini (jelas) ketimbang mengirim data yang tidak sesuai.
    return MenuListResponseSchema.parse(menu);
  }
}
