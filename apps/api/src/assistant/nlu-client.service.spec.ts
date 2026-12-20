import { BadGatewayException, GatewayTimeoutException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NluPrediction } from '@ngomongyuk/contracts';
import type { Env } from '../config/env.schema';
import { NluClientService } from './nlu-client.service';

const prediction: NluPrediction = {
  text: 'halo',
  normalized: 'halo',
  tokens: ['halo'],
  intent: 'greeting',
  confidence: 0.9,
  slots: [],
  tags: ['O'],
  needs_review: false,
  engine: 'rules',
};

describe('NluClientService', () => {
  const fetchMock = jest.spyOn(globalThis, 'fetch');
  let client: NluClientService;

  beforeEach(() => {
    jest.clearAllMocks();
    client = new NluClientService({
      get: (key: keyof Env) => (key === 'NLU_TIMEOUT_MS' ? 15_000 : 'http://nlu.test/'),
    } as unknown as ConfigService<Env, true>);
  });

  it('posts text to /parse with the configured timeout and validates the shared prediction response', async () => {
    const timeoutSpy = jest.spyOn(AbortSignal, 'timeout');
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(prediction),
    } as Response);

    await expect(client.predict('halo', 'session-1')).resolves.toEqual(prediction);
    expect(timeoutSpy).toHaveBeenCalledWith(15_000);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://nlu.test/parse',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ text: 'halo', session_id: 'session-1' }),
      }),
    );
    timeoutSpy.mockRestore();
  });

  it('turns a timeout into a gateway timeout', async () => {
    fetchMock.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));

    await expect(client.predict('halo', 'session-1')).rejects.toBeInstanceOf(
      GatewayTimeoutException,
    );
  });

  it('rejects a non-success NLU response', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 } as Response);

    await expect(client.predict('halo', 'session-1')).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('rejects malformed JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.reject(new SyntaxError('bad JSON')),
    } as Response);

    await expect(client.predict('halo', 'session-1')).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('rejects JSON that does not match the NLU contract', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ intent: 'legacy_label' }),
    } as Response);

    await expect(client.predict('halo', 'session-1')).rejects.toBeInstanceOf(BadGatewayException);
  });
});
