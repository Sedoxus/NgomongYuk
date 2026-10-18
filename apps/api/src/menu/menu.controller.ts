import { Controller, Get, Query } from '@nestjs/common';
import { MenuListResponseSchema, type MenuListResponse } from '@ngomongyuk/contracts';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { MenuService } from './menu.service';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

class MenuQueryDto extends createZodDto(
  z.object({
    category: z.string().trim().min(1).max(120).optional(),
    tag: z.string().trim().min(1).max(80).optional(),
    special: booleanQuery.optional(),
    available: booleanQuery.optional(),
  }),
) {}

@Controller('menu')
export class MenuController {
  constructor(private readonly menuService: MenuService) {}

  /** GET /menu — daftar kategori aktif beserta item menunya. */
  @Get()
  async getMenu(@Query() filters: MenuQueryDto): Promise<MenuListResponse> {
    const menu = await this.menuService.getMenu(filters);
    // Validasi terhadap kontrak sebelum dikirim: kalau bentuknya menyimpang,
    // kita mau gagal di sini (jelas) ketimbang mengirim data yang tidak sesuai.
    return MenuListResponseSchema.parse(menu);
  }
}
