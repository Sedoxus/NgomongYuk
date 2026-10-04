import type { MenuItem, OrderSummary, ToolInput, ToolName } from '@ngomongyuk/contracts';
import type { z } from 'zod';

export type ToolContext = { sessionId: string; turnId: string; requestId: string };

export type ToolOutputs = {
  search_menu: MenuItem[];
  get_specials: MenuItem[];
  get_order_summary: OrderSummary | null;
  add_items: OrderSummary;
  remove_item: OrderSummary;
  update_quantity: OrderSummary;
  update_note: OrderSummary;
  confirm_order: OrderSummary;
};

export type ToolDefinition<Name extends ToolName = ToolName> = {
  name: Name;
  mode: 'read' | 'mutate';
  inputSchema: z.ZodType<ToolInput<Name>>;
  execute(context: ToolContext, input: ToolInput<Name>): Promise<ToolOutputs[Name]>;
};

export type ToolResult<Name extends ToolName = ToolName> = {
  toolName: Name;
  mode: 'read' | 'mutate';
  data: ToolOutputs[Name];
};
