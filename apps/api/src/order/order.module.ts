import { Module } from '@nestjs/common';
import { OrderQueryService } from './order-query.service';
import { OrderActionService } from './order-action.service';
import { SessionModule } from 'src/session/session.module';

@Module({
  imports: [SessionModule],
  providers: [OrderQueryService, OrderActionService],
  exports: [OrderQueryService, OrderActionService],
})
export class OrderModule {}
