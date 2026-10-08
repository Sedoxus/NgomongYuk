import { Controller, Get, Patch, Param, Body, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { KitchenService } from './kitchen.service';
import { KitchenEventsService } from './kitchen-events.service';
import type { OrderStatus } from '@ngomongyuk/contracts';

@Controller('orders/kitchen')
export class KitchenController {
  constructor(
    private readonly kitchenService: KitchenService,
    private readonly eventsService: KitchenEventsService,
  ) {}

  @Get()
  async getActiveOrders() {
    return this.kitchenService.findActiveOrders();
  }

  @Patch(':id/status')
  async updateStatus(
    @Param('id') id: string,
    @Body('status') status: OrderStatus,
    @Body('version') version: number,
  ) {
    return this.kitchenService.updateStatus(id, status, version);
  }

  @Sse('events')
  events(): Observable<{ data: any }> {
    return this.eventsService.events$.pipe(
      map((order) => ({
        data: order,
      })),
    );
  }
}
