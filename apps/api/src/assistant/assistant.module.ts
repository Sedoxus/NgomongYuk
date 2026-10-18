import { Module } from '@nestjs/common';
import { MenuModule } from '../menu/menu.module';
import { OrderModule } from '../order/order.module';
import { SessionModule } from '../session/session.module';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { NluClientService } from './nlu-client.service';
import { ToolExecutorService } from './tool-executor.service';
import { ToolRegistryService } from './tool-registry.service';

@Module({
  imports: [MenuModule, OrderModule, SessionModule],
  controllers: [AssistantController],
  providers: [AssistantService, NluClientService, ToolRegistryService, ToolExecutorService],
})
export class AssistantModule {}
