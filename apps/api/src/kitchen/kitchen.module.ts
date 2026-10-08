import { Global, Module } from '@nestjs/common';
import { KitchenController } from './kitchen.controller';
import { KitchenService } from './kitchen.service';
import { KitchenEventsService } from './kitchen-events.service';
import { OrderModule } from '../order/order.module';

@Global()
@Module({
  imports: [OrderModule], // needed for OrderMapper
  controllers: [KitchenController],
  providers: [KitchenService, KitchenEventsService],
  exports: [KitchenEventsService, KitchenService],
})
export class KitchenModule {}
