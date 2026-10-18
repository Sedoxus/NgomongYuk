import { BadRequestException, Injectable } from '@nestjs/common';
import { ToolInputSchemas, ToolNameSchema, type ToolName } from '@ngomongyuk/contracts';
import { MenuService } from '../menu/menu.service';
import { OrderActionService } from '../order/order-action.service';
import { OrderQueryService } from '../order/order-query.service';
import type { ToolDefinition } from './tool.types';

/**
 * Daftar allowlist 8 tool yang boleh dijalankan. Hanya tool yang terdaftar di
 * sini yang bisa dipanggil; tiap tool menyatakan mode (read/mutate), schema
 * input, dan fungsi execute yang menyambung ke service domain yang tepat.
 */
@Injectable()
export class ToolRegistryService {
  private readonly definitions: { [Name in ToolName]: ToolDefinition<Name> };

  constructor(
    private readonly menus: MenuService,
    private readonly orders: OrderQueryService,
    private readonly actions: OrderActionService,
  ) {
    // --- READ tools: hanya membaca, tidak pernah menulis order_actions ---
    this.definitions = {
      search_menu: {
        name: 'search_menu',
        mode: 'read',
        inputSchema: ToolInputSchemas.search_menu,
        execute: async (_context, input) => {
          const items = await this.availableMenu();
          const query = input.query?.toLocaleLowerCase('id');
          const taste = input.taste?.toLocaleLowerCase('id');
          return items.filter(
            (item) =>
              (!query ||
                [item.name, ...item.aliases].some((name) =>
                  name.toLocaleLowerCase('id').includes(query),
                )) &&
              (!taste || item.tags.some((tag) => tag.toLocaleLowerCase('id') === taste)),
          );
        },
      },
      get_specials: {
        name: 'get_specials',
        mode: 'read',
        inputSchema: ToolInputSchemas.get_specials,
        execute: async () => (await this.availableMenu()).filter((item) => item.isSpecial),
      },
      get_order_summary: {
        name: 'get_order_summary',
        mode: 'read',
        inputSchema: ToolInputSchemas.get_order_summary,
        execute: (context) => this.orders.findBySessionId(context.sessionId),
      },
      // --- MUTATE tools: mengubah order via OrderActionService (idempotent per requestId) ---
      add_items: {
        name: 'add_items',
        mode: 'mutate',
        inputSchema: ToolInputSchemas.add_items,
        execute: (context, input) => this.actions.addItems({ sessionId: context.sessionId }, input),
      },
      remove_item: {
        name: 'remove_item',
        mode: 'mutate',
        inputSchema: ToolInputSchemas.remove_item,
        execute: (context, input) =>
          this.actions.removeItem({ sessionId: context.sessionId }, input),
      },
      update_quantity: {
        name: 'update_quantity',
        mode: 'mutate',
        inputSchema: ToolInputSchemas.update_quantity,
        execute: (context, input) =>
          this.actions.updateQuantity({ sessionId: context.sessionId }, input),
      },
      update_note: {
        name: 'update_note',
        mode: 'mutate',
        inputSchema: ToolInputSchemas.update_note,
        execute: (context, input) =>
          this.actions.updateNote({ sessionId: context.sessionId }, input),
      },
      confirm_order: {
        name: 'confirm_order',
        mode: 'mutate',
        inputSchema: ToolInputSchemas.confirm_order,
        execute: (context, input) =>
          this.actions.confirmOrder({ sessionId: context.sessionId }, input),
      },
    };
  }

  list(): ToolDefinition[] {
    return Object.values(this.definitions);
  }

  get<Name extends ToolName>(name: Name): ToolDefinition<Name>;
  get(name: string): ToolDefinition;
  get(name: string): ToolDefinition {
    const parsed = ToolNameSchema.safeParse(name);
    if (!parsed.success) throw new BadRequestException('Unknown tool');
    return this.definitions[parsed.data];
  }

  // Helper bersama untuk read tools: ambil menu lalu saring hanya item yang
  // tersedia DAN kategorinya aktif, sehingga tool tidak pernah menyarankan
  // menu yang sudah dinonaktifkan.
  private async availableMenu() {
    const menu = await this.menus.getMenu();
    const activeCategoryIds = new Set(
      menu.categories.filter((category) => category.isActive).map(({ id }) => id),
    );
    return menu.items.filter((item) => item.isAvailable && activeCategoryIds.has(item.categoryId));
  }
}
