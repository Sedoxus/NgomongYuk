import type { NluIntent } from '@ngomongyuk/contracts';

export type AssistantRoute =
  | 'add_items'
  | 'remove_item'
  | 'update_quantity'
  | 'update_note'
  | 'prepare_summary'
  | 'confirm_order'
  | 'cancel_order'
  | 'read_menu'
  | 'recommendation'
  | 'greeting'
  | 'repeat'
  | 'clarify';

const ROUTES: Record<NluIntent, AssistantRoute> = {
  greeting: 'greeting',
  query_menu: 'read_menu',
  recommendation: 'recommendation',
  add_order: 'add_items',
  remove_item: 'remove_item',
  update_quantity: 'update_quantity',
  update_note: 'update_note',
  order_summary: 'prepare_summary',
  confirm_order: 'confirm_order',
  cancel_order: 'cancel_order',
  repeat: 'repeat',
  other: 'read_menu',
};

export function routeIntent(intent: NluIntent): AssistantRoute {
  return ROUTES[intent];
}
