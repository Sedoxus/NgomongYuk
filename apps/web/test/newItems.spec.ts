import { describe, expect, it } from 'vitest';
import type { OrderItem, OrderSummary } from '@ngomongyuk/contracts';
import { findNewItemIds } from '../src/features/order/newItems';

function item(id: string, quantity: number): OrderItem {
  return {
    id,
    menuItemId: `menu-${id}`,
    itemNameSnapshot: `Item ${id}`,
    unitPriceRupiah: 10_000,
    quantity,
    modifierNotes: null,
    lineTotalRupiah: 10_000 * quantity,
  };
}

function order(items: OrderItem[]): OrderSummary {
  return {
    id: 'order-1',
    sessionId: 'session-1',
    orderNumber: null,
    status: 'draft',
    totalAmountRupiah: items.reduce((sum, i) => sum + i.lineTotalRupiah, 0),
    version: 1,
    confirmedVia: null,
    items,
  };
}

describe('findNewItemIds', () => {
  it('marks every item new on the first order', () => {
    expect(findNewItemIds(null, order([item('a', 1), item('b', 2)]))).toEqual(['a', 'b']);
  });

  it('marks added items and items whose quantity grew', () => {
    const before = order([item('a', 1), item('b', 2)]);
    const after = order([item('a', 1), item('b', 3), item('c', 1)]);
    expect(findNewItemIds(before, after)).toEqual(['b', 'c']);
  });

  it('marks nothing when the order is unchanged or gone', () => {
    const same = order([item('a', 1)]);
    expect(findNewItemIds(same, same)).toEqual([]);
    expect(findNewItemIds(same, null)).toEqual([]);
  });
});
