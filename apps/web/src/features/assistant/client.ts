import {
  AssistantTurnResponseSchema,
  type AssistantTurnRequest,
  type AssistantTurnResponse,
} from '@ngomongyuk/contracts';
import { requestJson } from '../api/http';

export type SendAssistantTurnOptions = {
  signal?: AbortSignal;
  baseUrl?: string;
};

export async function sendAssistantTurn(
  request: AssistantTurnRequest,
  options: SendAssistantTurnOptions = {},
): Promise<AssistantTurnResponse> {
  return requestJson<AssistantTurnResponse>('/api/assistant/turns', {
    method: 'POST',
    body: JSON.stringify(request),
    signal: options.signal,
    baseUrl: options.baseUrl,
    schema: AssistantTurnResponseSchema,
  });
}
