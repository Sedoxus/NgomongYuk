import { createZodDto } from 'nestjs-zod';
import { AssistantTurnRequestSchema } from '@ngomongyuk/contracts';

export class AssistantTurnDto extends createZodDto(AssistantTurnRequestSchema) {}
