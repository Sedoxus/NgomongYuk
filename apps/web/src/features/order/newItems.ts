import type { OrderSummary } from '@ngomongyuk/contracts';

/**
 * Item yang baru masuk atau bertambah jumlahnya dibanding order sebelumnya,
 * untuk disorot di struk setelah asisten menjawab.
 */
export function findNewItemIds(previous: OrderSummary | null, next: OrderSummary | null): string[] {
  if (!next) return [];
  const previousQuantity = new Map(previous?.items.map((item) => [item.id, item.quantity]));
  return next.items
    .filter((item) => (previousQuantity.get(item.id) ?? 0) < item.quantity)
    .map((item) => item.id);
}
