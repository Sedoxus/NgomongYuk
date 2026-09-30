import { Injectable, NotFoundException } from '@nestjs/common';
import type { OrderSummary } from '@ngomongyuk/contracts';
import { PrismaService } from '../prisma/prisma.service';
import { mapOrderToSummary, ORDER_SUMMARY_INCLUDE } from './order.mapper';

@Injectable()
export class OrderQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async findBySessionId(sessionId: string): Promise<OrderSummary | null> {
    const order = await this.prisma.order.findUnique({
      where: { sessionId },
      include: ORDER_SUMMARY_INCLUDE,
    });

    return order ? mapOrderToSummary(order) : null;
  }

  async getSummaryByOrderId(orderId: string): Promise<OrderSummary> {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_SUMMARY_INCLUDE,
    });

    if (!order) {
      throw new NotFoundException('Order not found');
    }

    return mapOrderToSummary(order);
  }
}
