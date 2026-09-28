import { describe, expect, it } from 'vitest';
import {
  AddItemsInputSchema,
  ConfirmOrderInputSchema,
  RemoveItemInputSchema,
  UpdateNoteInputSchema,
  UpdateQuantityInputSchema,
} from './order-action.js';

const id = '550e8400-e29b-41d4-a716-446655440000';

describe('order action contracts', () => {
  it('accepts a valid mutation without any client-supplied price', () => {
    expect(
      AddItemsInputSchema.safeParse({
        requestId: id,
        items: [{ menuItemId: id, quantity: 2, modifierNotes: 'saus dipisah' }],
      }).success,
    ).toBe(true);
  });

  it('rejects zero quantity for an order mutation', () => {
    expect(
      UpdateQuantityInputSchema.safeParse({ requestId: id, orderItemId: id, quantity: 0 }).success,
    ).toBe(false);
  });

  it('requires a request ID for every mutating tool input', () => {
    expect(
      AddItemsInputSchema.safeParse({ items: [{ menuItemId: id, quantity: 1 }] }).success,
    ).toBe(false);
    expect(RemoveItemInputSchema.safeParse({ orderItemId: id }).success).toBe(false);
    expect(UpdateQuantityInputSchema.safeParse({ orderItemId: id, quantity: 1 }).success).toBe(
      false,
    );
    expect(
      UpdateNoteInputSchema.safeParse({ orderItemId: id, modifierNotes: 'tanpa es' }).success,
    ).toBe(false);
    expect(ConfirmOrderInputSchema.safeParse({}).success).toBe(false);
  });

  it('rejects client-supplied prices from item mutation input', () => {
    expect(
      AddItemsInputSchema.safeParse({
        requestId: id,
        items: [{ menuItemId: id, quantity: 2, unitPriceRupiah: 18000 }],
      }).success,
    ).toBe(false);
  });
});
