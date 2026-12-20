import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NluPredictionSchema, type NluPrediction } from '@ngomongyuk/contracts';
import type { Env } from '../config/env.schema';

/**
 * Client HTTP ke service NLU Python (POST /parse). Tugasnya kirim teks dan
 * mengembalikan prediksi intent/slot yang SUDAH divalidasi ke kontrak bersama.
 * Setiap mode kegagalan dipetakan ke exception HTTP yang jelas.
 */
@Injectable()
export class NluClientService {
  constructor(private readonly config: ConfigService<Env, true>) {}

  async predict(text: string, sessionId: string): Promise<NluPrediction> {
    const baseUrl = this.config.get('NLU_URL', { infer: true });
    const timeoutMs = this.config.get('NLU_TIMEOUT_MS', { infer: true });

    // 1) Panggil NLU dengan batas waktu dari env (default 15 detik). Timeout -> 504, gagal konek -> 503.
    let response: Response;
    try {
      response = await fetch(new URL('/parse', baseUrl).toString(), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, session_id: sessionId }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      if (isTimeout(error)) {
        throw new GatewayTimeoutException('NLU request timed out');
      }
      throw new ServiceUnavailableException('NLU service is unavailable');
    }

    // 2) Status non-2xx dari NLU -> 502 (NLU bermasalah, bukan request kita).
    if (!response.ok) {
      throw new BadGatewayException(`NLU service returned HTTP ${response.status}`);
    }

    // 3) Body harus JSON valid.
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw new BadGatewayException('NLU service returned malformed JSON');
    }

    // 4) Dan harus cocok dengan kontrak NluPrediction (jaga agar bentuk stabil).
    const prediction = NluPredictionSchema.safeParse(body);
    if (!prediction.success) {
      throw new BadGatewayException('NLU response does not match the shared contract');
    }
    return prediction.data;
  }
}

function isTimeout(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && 'name' in error && error.name === 'TimeoutError'
  );
}
