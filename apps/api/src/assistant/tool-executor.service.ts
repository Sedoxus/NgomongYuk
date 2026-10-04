import { BadRequestException, Injectable } from '@nestjs/common';
import { ToolNameSchema, type ToolName } from '@ngomongyuk/contracts';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext, ToolResult } from './tool.types';

/**
 * Gerbang tunggal untuk menjalankan tool. Memvalidasi SEBELUM mengeksekusi,
 * sehingga NLU/router tidak bisa memanggil tool asing atau mengirim input ngawur.
 */
@Injectable()
export class ToolExecutorService {
  constructor(private readonly registry: ToolRegistryService) {}
  // Dua overload: versi ketat (nama tool yang diketahui -> hasil bertipe) dan
  // versi longgar (nama string sembarang -> hasil umum) untuk pemanggilan dinamis.
  execute<Name extends ToolName>(
    name: Name,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<ToolResult<Name>>;
  execute(name: string, rawInput: unknown, context: ToolContext): Promise<ToolResult>;
  async execute(name: string, rawInput: unknown, context: ToolContext): Promise<ToolResult> {
    // 1) Tolak nama tool yang bukan bagian dari allowlist.
    const toolName = ToolNameSchema.safeParse(name);
    if (!toolName.success) throw new BadRequestException('Unknown tool');

    // 2) Validasi input memakai schema milik tool itu; tolak kalau tidak valid.
    const definition = this.registry.get(toolName.data);
    const parsed = definition.inputSchema.safeParse(rawInput);
    if (!parsed.success) throw new BadRequestException('Invalid tool input');

    // 3) Guard mutasi: tool yang mengubah data WAJIB membawa requestId yang
    //    cocok dengan requestId turn (kunci idempotency agar tidak dobel).
    if (
      definition.mode === 'mutate' &&
      (!('requestId' in parsed.data) || parsed.data.requestId !== context.requestId)
    ) {
      throw new BadRequestException('Mutation requestId must match the turn context');
    }

    // 4) Baru jalankan handler sebenarnya dan bungkus hasilnya + metadata.
    return {
      toolName: definition.name,
      mode: definition.mode,
      data: await definition.execute(context, parsed.data),
    };
  }
}
