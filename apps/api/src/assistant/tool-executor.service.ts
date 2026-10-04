import { BadRequestException, Injectable } from '@nestjs/common';
import { ToolNameSchema, type ToolName } from '@ngomongyuk/contracts';
import { ToolRegistryService } from './tool-registry.service';
import type { ToolContext, ToolResult } from './tool.types';

@Injectable()
export class ToolExecutorService {
  constructor(private readonly registry: ToolRegistryService) {}
  execute<Name extends ToolName>(
    name: Name,
    rawInput: unknown,
    context: ToolContext,
  ): Promise<ToolResult<Name>>;
  execute(name: string, rawInput: unknown, context: ToolContext): Promise<ToolResult>;
  async execute(name: string, rawInput: unknown, context: ToolContext): Promise<ToolResult> {
    const toolName = ToolNameSchema.safeParse(name);
    if (!toolName.success) throw new BadRequestException('Unknown tool');

    const definition = this.registry.get(toolName.data);
    const parsed = definition.inputSchema.safeParse(rawInput);
    if (!parsed.success) throw new BadRequestException('Invalid tool input');

    if (
      definition.mode === 'mutate' &&
      (!('requestId' in parsed.data) || parsed.data.requestId !== context.requestId)
    ) {
      throw new BadRequestException('Mutation requestId must match the turn context');
    }

    return {
      toolName: definition.name,
      mode: definition.mode,
      data: await definition.execute(context, parsed.data),
    };
  }
}
