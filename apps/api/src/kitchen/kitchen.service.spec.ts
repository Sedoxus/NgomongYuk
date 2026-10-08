jest.mock('../prisma/prisma.service', () => ({
  PrismaService: class PrismaService {},
}));

import { Test, TestingModule } from '@nestjs/testing';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { KitchenService } from './kitchen.service';
import { KitchenEventsService } from './kitchen-events.service';

describe('KitchenService', () => {
  let service: KitchenService;
  let prisma: PrismaService;
  let events: KitchenEventsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        KitchenService,
        {
          provide: PrismaService,
          useValue: {
            order: {
              findMany: jest.fn(),
              findUnique: jest.fn(),
              update: jest.fn(),
            },
          },
        },
        {
          provide: KitchenEventsService,
          useValue: {
            emitOrderUpdated: jest.fn(),
          },
        },
      ],
    }).compile();

    service = module.get<KitchenService>(KitchenService);
    prisma = module.get<PrismaService>(PrismaService);
    events = module.get<KitchenEventsService>(KitchenEventsService);
  });

  describe('findActiveOrders', () => {
    it('returns only submitted, preparing, and ready orders, sorted oldest first', async () => {
      // Setup mock return
      const mockPrismaOrders = [
        {
          id: '1',
          sessionId: 's1',
          orderNumber: 'A001',
          status: 'submitted',
          totalAmountRupiah: 10000n,
          version: 1,
          createdAt: new Date('2026-10-01T10:00:00Z'),
          orderItems: [],
        },
        {
          id: '2',
          sessionId: 's2',
          orderNumber: 'A002',
          status: 'preparing',
          totalAmountRupiah: 20000n,
          version: 1,
          createdAt: new Date('2026-10-01T09:00:00Z'),
          orderItems: [],
        }
      ];

      jest.spyOn(prisma.order, 'findMany').mockResolvedValue(mockPrismaOrders as any);

      const result = await service.findActiveOrders();

      expect(prisma.order.findMany).toHaveBeenCalledWith({
        where: { status: { in: ['submitted', 'preparing', 'ready'] } },
        orderBy: { createdAt: 'asc' },
        include: {
          orderItems: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            include: { menuItem: { select: { displayNumber: true } } },
          },
        },
      });

      // Assert oldest first conceptually tested by the orderBy arg,
      // and assert snapshot data / mapper is used.
      expect(result.length).toBe(2);
      expect(result[0].orderNumber).toBe('A001');
      expect(result[0].totalAmountRupiah).toBe(10000); // Mapped to number
    });
  });

  describe('updateStatus', () => {
    it('successfully transitions to next step, bumps version, and emits event', async () => {
      const existingOrder = {
        id: '1',
        status: 'submitted',
        version: 1,
        orderItems: [],
      };
      const updatedOrder = {
        ...existingOrder,
        status: 'preparing',
        version: 2,
      };

      jest.spyOn(prisma.order, 'findUnique').mockResolvedValue(existingOrder as any);
      jest.spyOn(prisma.order, 'update').mockResolvedValue(updatedOrder as any);

      const result = await service.updateStatus('1', 'preparing', 1);

      expect(prisma.order.update).toHaveBeenCalledWith({
        where: { id: '1', version: 1 },
        data: {
          status: 'preparing',
          version: { increment: 1 },
        },
        include: {
          orderItems: {
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
            include: { menuItem: { select: { displayNumber: true } } },
          },
        },
      });
      expect(events.emitOrderUpdated).toHaveBeenCalled();
      expect(result.status).toBe('preparing');
      expect(result.version).toBe(2);
    });

    it('throws ConflictException on stale version', async () => {
      const existingOrder = {
        id: '1',
        status: 'submitted',
        version: 2, // Current version is 2
        orderItems: [],
      };
      
      jest.spyOn(prisma.order, 'findUnique').mockResolvedValue(existingOrder as any);
      
      // Try to update expecting version 1
      await expect(service.updateStatus('1', 'preparing', 1)).rejects.toThrow(ConflictException);
      expect(prisma.order.update).not.toHaveBeenCalled();
    });

    it('throws ConflictException on backward or skip transition', async () => {
      const existingOrder = {
        id: '1',
        status: 'submitted', // Currently submitted
        version: 1,
        orderItems: [],
      };
      jest.spyOn(prisma.order, 'findUnique').mockResolvedValue(existingOrder as any);
      
      // Skip transition
      await expect(service.updateStatus('1', 'ready', 1)).rejects.toThrow(ConflictException);
      
      // Backward transition
      await expect(service.updateStatus('1', 'draft', 1)).rejects.toThrow(ConflictException);
    });

    it('throws NotFoundException if order does not exist', async () => {
      jest.spyOn(prisma.order, 'findUnique').mockResolvedValue(null);
      await expect(service.updateStatus('invalid-id', 'preparing', 1)).rejects.toThrow(NotFoundException);
    });
  });
});
