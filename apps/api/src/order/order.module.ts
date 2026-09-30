import { Module } from '@nestjs/common';
import { OrderQueryService } from './order-query.service';

@Module({
  providers: [OrderQueryService],
  exports: [OrderQueryService],
})
export class OrderModule {}
