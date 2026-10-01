jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { NotFoundException } from '@nestjs/common';
import { OrderSummarySchema } from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { mapOrderToSummary } from './order.mapper';
import { OrderQueryService } from './order-query.service';

const ORDER_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const EARLIER_ITEM_ID = '33333333-3333-4333-8333-333333333333';
const LATER_ITEM_ID = '44444444-4444-4444-8444-444444444444';
const MENU_ITEM_ID = '55555555-5555-4555-8555-555555555555';

const orderRecord: Parameters<typeof mapOrderToSummary>[0] = {
  id: ORDER_ID,
  sessionId: SESSION_ID,
  orderNumber: null,
  status: 'draft',
  totalAmountRupiah: 135_000n,
  version: 2,
  confirmedVia: null,
  confirmedAt: null,
  createdAt: new Date('2026-09-30T10:00:00.000Z'),
  updatedAt: new Date('2026-09-30T10:00:02.000Z'),
  orderItems: [
    {
      id: LATER_ITEM_ID,
      orderId: ORDER_ID,
      menuItemId: MENU_ITEM_ID,
      itemNameSnapshot: 'Ayam Crispy (nama saat dipesan)',
      unitPriceRupiah: 62_500n,
      quantity: 2,
      modifierNotes: 'saus dipisah',
      lineTotalRupiah: 125_000n,
      createdAt: new Date('2026-09-30T10:00:02.000Z'),
      menuItem: { displayNumber: 14 },
    },
    {
      id: EARLIER_ITEM_ID,
      orderId: ORDER_ID,
      menuItemId: MENU_ITEM_ID,
      itemNameSnapshot: 'Nasi Putih',
      unitPriceRupiah: 10_000n,
      quantity: 1,
      modifierNotes: null,
      lineTotalRupiah: 10_000n,
      createdAt: new Date('2026-09-30T10:00:01.000Z'),
      menuItem: { displayNumber: 2 },
    },
  ],
};

const expectedSummary = {
  id: ORDER_ID,
  sessionId: SESSION_ID,
  orderNumber: null,
  status: 'draft',
  totalAmountRupiah: 135_000,
  version: 2,
  confirmedVia: null,
  items: [
    {
      id: EARLIER_ITEM_ID,
      menuItemId: MENU_ITEM_ID,
      itemNameSnapshot: 'Nasi Putih',
      unitPriceRupiah: 10_000,
      quantity: 1,
      modifierNotes: null,
      lineTotalRupiah: 10_000,
    },
    {
      id: LATER_ITEM_ID,
      menuItemId: MENU_ITEM_ID,
      itemNameSnapshot: 'Ayam Crispy (nama saat dipesan)',
      unitPriceRupiah: 62_500,
      quantity: 2,
      modifierNotes: 'saus dipisah',
      lineTotalRupiah: 125_000,
    },
  ],
};

describe('mapOrderToSummary', () => {
  it('converts BigInt amounts, preserves snapshots/nulls, and sorts items deterministically', () => {
    const summary = mapOrderToSummary(orderRecord);

    expect(summary).toEqual(expectedSummary);
    expect(OrderSummarySchema.parse(summary)).toEqual(expectedSummary);
  });
});

describe('OrderQueryService', () => {
  const findUnique = jest.fn<Promise<unknown>, [unknown]>();
  const prisma = {
    order: { findUnique },
  } as unknown as PrismaService;

  let service: OrderQueryService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new OrderQueryService(prisma);
    findUnique.mockResolvedValue(orderRecord);
  });

  it('loads an order by session ID from Postgres and returns the shared summary', async () => {
    await expect(service.findBySessionId(SESSION_ID)).resolves.toEqual(expectedSummary);

    expect(findUnique).toHaveBeenCalledWith({
      where: { sessionId: SESSION_ID },
      include: {
        orderItems: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: { menuItem: { select: { displayNumber: true } } },
        },
      },
    });
  });

  it('returns null when a session has no persisted order', async () => {
    findUnique.mockResolvedValue(null);

    await expect(service.findBySessionId(SESSION_ID)).resolves.toBeNull();
  });

  it('loads by order ID and reports a missing order as not found', async () => {
    findUnique.mockResolvedValueOnce(orderRecord).mockResolvedValueOnce(null);

    await expect(service.getSummaryByOrderId(ORDER_ID)).resolves.toEqual(expectedSummary);
    expect(findUnique).toHaveBeenNthCalledWith(1, {
      where: { id: ORDER_ID },
      include: {
        orderItems: {
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          include: { menuItem: { select: { displayNumber: true } } },
        },
      },
    });
    await expect(service.getSummaryByOrderId(ORDER_ID)).rejects.toBeInstanceOf(NotFoundException);
  });
});
