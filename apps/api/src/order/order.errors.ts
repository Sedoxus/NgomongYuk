/**
 * Domain errors for the order module.
 *
 * These are intentionally plain errors (not Nest HTTP exceptions): they signal
 * a domain condition to the service layer, which decides how to react (e.g.
 * walk an order back to draft) before translating the outcome into an HTTP
 * response. Keeping them out of the service file avoids mixing error type
 * declarations with business logic.
 */

/**
 * Raised inside the confirm transaction when a line item's menu is no longer
 * available or its price no longer matches the snapshot. The transaction must
 * roll back, so the walk-back to draft is performed by the caller in a separate
 * transaction. Carries the orderId so the caller knows which order to reset.
 */
export class OrderRevalidationError extends Error {
  constructor(public readonly orderId: string) {
    super('Menu availability or price changed');
  }
}
