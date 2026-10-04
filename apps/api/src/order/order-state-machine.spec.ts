import { ConflictException } from '@nestjs/common';
import type { OrderStatus } from '@ngomongyuk/contracts';
import { assertTransition, canTransition } from './order-state-machine';

/**
 * Unit tests for the order state machine. Pure function tests, no DB/Redis.
 *
 * The legal path is:
 *   draft -> awaiting_confirmation -> submitted -> preparing -> ready -> completed
 * plus cancellation from the pre-submit states and a single "walk back" from
 * awaiting_confirmation to draft (used when confirm-time price revalidation
 * fails). Everything else -- reverse moves, skips, no-ops, and any move out of
 * a terminal state -- must be rejected.
 */
describe('order-state-machine', () => {
  describe('canTransition', () => {
    // ---- legal transitions -------------------------------------------------
    it.each<[OrderStatus, OrderStatus]>([
      // happy path, one hop at a time
      ['draft', 'awaiting_confirmation'],
      ['awaiting_confirmation', 'submitted'],
      ['submitted', 'preparing'],
      ['preparing', 'ready'],
      ['ready', 'completed'],
      // cancellation is allowed only before the order is submitted
      ['draft', 'cancelled'],
      ['awaiting_confirmation', 'cancelled'],
      // confirm-time price revalidation failed -> walk awaiting back to draft
      ['awaiting_confirmation', 'draft'],
    ])('allows %s -> %s', (from, to) => {
      expect(canTransition(from, to)).toBe(true);
    });

    // ---- illegal: skips ----------------------------------------------------
    it.each<[OrderStatus, OrderStatus]>([
      ['draft', 'submitted'], // skips awaiting_confirmation
      ['draft', 'preparing'],
      ['draft', 'ready'],
      ['draft', 'completed'],
      ['awaiting_confirmation', 'preparing'], // skips submitted
      ['awaiting_confirmation', 'ready'],
      ['submitted', 'ready'], // skips preparing
      ['submitted', 'completed'],
      ['preparing', 'completed'], // skips ready
    ])('rejects skip %s -> %s', (from, to) => {
      expect(canTransition(from, to)).toBe(false);
    });

    // ---- illegal: reverse moves -------------------------------------------
    it.each<[OrderStatus, OrderStatus]>([
      ['submitted', 'draft'],
      ['submitted', 'awaiting_confirmation'],
      ['preparing', 'submitted'],
      ['preparing', 'awaiting_confirmation'],
      ['ready', 'preparing'],
      ['ready', 'submitted'],
      ['completed', 'ready'],
      ['completed', 'preparing'],
    ])('rejects reverse %s -> %s', (from, to) => {
      expect(canTransition(from, to)).toBe(false);
    });

    // ---- illegal: cancellation after submit -------------------------------
    it.each<[OrderStatus, OrderStatus]>([
      ['submitted', 'cancelled'],
      ['preparing', 'cancelled'],
      ['ready', 'cancelled'],
    ])('rejects post-submit cancellation %s -> %s', (from, to) => {
      expect(canTransition(from, to)).toBe(false);
    });

    // ---- illegal: leaving a terminal state --------------------------------
    const terminalStates: OrderStatus[] = ['completed', 'cancelled', 'expired'];
    const everyStatus: OrderStatus[] = [
      'draft',
      'awaiting_confirmation',
      'submitted',
      'preparing',
      'ready',
      'completed',
      'cancelled',
      'expired',
    ];
    const terminalExits = terminalStates.flatMap((from) =>
      everyStatus.filter((to) => to !== from).map((to) => [from, to] as [OrderStatus, OrderStatus]),
    );
    it.each(terminalExits)('rejects leaving terminal state %s -> %s', (from, to) => {
      expect(canTransition(from, to)).toBe(false);
    });

    // ---- illegal: no-op (same status) -------------------------------------
    it.each<OrderStatus>([
      'draft',
      'awaiting_confirmation',
      'submitted',
      'preparing',
      'ready',
      'completed',
      'cancelled',
      'expired',
    ])('rejects the no-op transition %s -> %s', (status) => {
      expect(canTransition(status, status)).toBe(false);
    });
  });

  describe('assertTransition', () => {
    it('does not throw on a legal transition', () => {
      expect(() => assertTransition('draft', 'awaiting_confirmation')).not.toThrow();
      expect(() => assertTransition('awaiting_confirmation', 'submitted')).not.toThrow();
      expect(() => assertTransition('awaiting_confirmation', 'draft')).not.toThrow();
    });

    it('throws ConflictException on an illegal transition', () => {
      expect(() => assertTransition('draft', 'submitted')).toThrow(ConflictException);
      expect(() => assertTransition('submitted', 'draft')).toThrow(ConflictException);
      expect(() => assertTransition('completed', 'ready')).toThrow(ConflictException);
    });

    it('includes both states in the thrown message', () => {
      expect(() => assertTransition('draft', 'submitted')).toThrow('draft -> submitted');
    });
  });
});
