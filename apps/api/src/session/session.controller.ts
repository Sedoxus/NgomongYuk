import { Controller, Post } from '@nestjs/common';
import { CreateSessionResponseSchema, type CreateSessionResponse } from '@ngomongyuk/contracts';
import { SessionService } from './session.service';

@Controller('sessions')
export class SessionController {
  constructor(private readonly sessionService: SessionService) {}

  @Post()
  async create(): Promise<CreateSessionResponse> {
    return CreateSessionResponseSchema.parse(await this.sessionService.create());
  }
}
