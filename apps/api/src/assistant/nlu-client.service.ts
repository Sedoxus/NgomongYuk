import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NluPredictionSchema, type NluPrediction } from '@ngomongyuk/contracts';
import type { Env } from '../config/env.schema';

const NLU_TIMEOUT_MS = 5_000;

@Injectable()
export class NluClientService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async predict(text: string, sessionId: string): Promise<NluPrediction> {
    const baseUrl = this.config.get('NLU_URL', { infer: true });
    let response: Response;
    try {
      response = await fetch(new URL('/parse', baseUrl).toString(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, session_id: sessionId }),
        signal: AbortSignal.timeout(NLU_TIMEOUT_MS),
      });
    } catch (error) {
      if (isTimeout(error)) {
        throw new GatewayTimeoutException('NLU request timed out');
      }
      throw new ServiceUnavailableException('NLU service is unavailable');
    }

    if (!response.ok) {
      throw new BadGatewayException(`NLU service returned HTTP ${response.status}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException('NLU service returned malformed JSON');
    }

    const prediction = NluPredictionSchema.safeParse(body);
    if (!prediction.success) {
      throw new BadGatewayException('NLU response does not match the shared contract');
    }
    return prediction.data;
  }
}

function isTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    error.name === 'TimeoutError'
  );
}
