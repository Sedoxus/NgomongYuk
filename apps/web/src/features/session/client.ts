import {
  CreateSessionResponseSchema,
  type CreateSessionResponse,
} from '@ngomongyuk/contracts';
import { requestJson } from '../api/http';

export type CreateSessionOptions = {
  signal?: AbortSignal;
  baseUrl?: string;
};

export async function createSession(options: CreateSessionOptions = {}): Promise<CreateSessionResponse> {
  return requestJson<CreateSessionResponse>('/api/sessions', {
    method: 'POST',
    signal: options.signal,
    baseUrl: options.baseUrl,
    schema: CreateSessionResponseSchema,
  });
}
