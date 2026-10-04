import { ConflictException } from '@nestjs/common';
import type { OrderStatus } from '@ngomongyuk/contracts';

/**
 * Single source of truth for legal order status transitions.
 *
 * Customer-voice flow (Task 08) drives:
 *   draft -> awaiting_confirmation -> submitted
 * Kitchen flow (Task 16-17) drives:
 *   submitted -> preparing -> ready -> completed
 * Cancellation is only allowed while the order has not been submitted:
 *   draft | awaiting_confirmation -> cancelled
 * A failed price revalidation at confirm time walks awaiting back to draft:
 *   awaiting_confirmation -> draft
 *
 * Every other move (reverse, skip, or out of a terminal state) is rejected so
 * no layer can advance an order along a path the ERD never intended.
 */
const ALLOWED_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  draft: ['awaiting_confirmation', 'cancelled'],
  awaiting_confirmation: ['submitted', 'draft', 'cancelled'],
  submitted: ['preparing'],
  preparing: ['ready'],
  ready: ['completed'],
  completed: [],
  cancelled: [],
  expired: [], //nanti draft atau awaiting_confirmation  bisa expired -> skrg blm bisa karena nanti unit testnya failed *di code blm di implementasikan expired
};

/** True when `from -> to` is a legal transition (a no-op `from === to` is not). */
export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/**
 * Guard a transition, throwing `ConflictException` when it is illegal. Use this
 * before writing a new status so the rejection surfaces as a 409 rather than a
 * silent bad write.
 */
export function assertTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransition(from, to)) {
    throw new ConflictException(`Illegal order transition: ${from} -> ${to}`);
  }
}
