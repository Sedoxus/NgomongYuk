import { Body, Controller, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AssistantTurnResponse } from '@ngomongyuk/contracts';
import { AssistantService } from './assistant.service';
import { AssistantTurnDto } from './dto/assistant-turn.dto';

@ApiTags('assistant')
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('turns')
  handleTurn(@Body() request: AssistantTurnDto): Promise<AssistantTurnResponse> {
    return this.assistant.handleTurn(request);
  }
}
