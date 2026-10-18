import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sendAssistantTurn } from '../src/features/assistant/client';
import { HttpError } from '../src/features/api/http';

describe('assistant client', () => {
  const fakeSessionId = '11111111-1111-4111-8111-111111111111';
  const fakeRequestId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('successfully sends turn request and validates valid response', async () => {
    const validResponse = {
      turnId: 'turn-1',
      prediction: {
        text: 'mau dua ayam crispy',
        normalized: 'mau dua ayam crispy',
        tokens: ['mau', 'dua', 'ayam', 'crispy'],
        intent: 'add_order',
        confidence: 0.98,
        slots: [
          {
            type: 'quantity',
            value: 2,
            score: 0.99,
            start: 4,
            end: 7,
            menu_item_id: null,
            display_number: null,
          },
          {
            type: 'menu',
            value: 'ayam crispy',
            score: 0.98,
            start: 8,
            end: 19,
            menu_item_id: '33333333-3333-4333-8333-333333333333',
            display_number: 1,
          },
        ],
        tags: ['O', 'B-qty', 'B-menu', 'I-menu'],
        needs_review: false,
        engine: 'rules',
      },
      executedTool: 'add_items',
      phase: 'collecting',
      responseText: 'Dua ayam crispy sudah ditambahkan.',
      order: {
        id: '44444444-4444-4444-8444-444444444444',
        sessionId: fakeSessionId,
        orderNumber: null,
        status: 'draft',
        confirmedVia: null,
        totalAmountRupiah: 36000,
        version: 1,
        items: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            menuItemId: '33333333-3333-4333-8333-333333333333',
            itemNameSnapshot: 'Ayam Crispy',
            unitPriceRupiah: 18000,
            quantity: 2,
            modifierNotes: null,
            lineTotalRupiah: 36000,
          },
        ],
      },
      needsClarification: false,
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => validResponse,
    } as Response);

    const result = await sendAssistantTurn({
      sessionId: fakeSessionId,
      turnId: 'turn-1',
      requestId: fakeRequestId,
      text: 'mau dua ayam crispy',
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/assistant/turns',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          sessionId: fakeSessionId,
          turnId: 'turn-1',
          requestId: fakeRequestId,
          text: 'mau dua ayam crispy',
        }),
      }),
    );
    const headers = fetchSpy.mock.calls[0][1]?.headers;
    expect(
      headers instanceof Headers
        ? headers.get('Content-Type')
        : (headers as Record<string, string>)?.['Content-Type'],
    ).toBe('application/json');
    expect(result.turnId).toBe('turn-1');
    expect(result.phase).toBe('collecting');
    expect(result.order?.totalAmountRupiah).toBe(36000);
  });

  it('rejects when response fails schema validation', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ invalid: 'payload' }),
    } as Response);

    await expect(
      sendAssistantTurn({
        sessionId: fakeSessionId,
        turnId: 'turn-1',
        requestId: fakeRequestId,
        text: 'halo',
      }),
    ).rejects.toThrow();
  });

  it('throws HttpError on non-2xx status', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({ message: 'Invalid session' }),
    } as Response);

    await expect(
      sendAssistantTurn({
        sessionId: fakeSessionId,
        turnId: 'turn-1',
        requestId: fakeRequestId,
        text: 'halo',
      }),
    ).rejects.toThrowError(HttpError);
  });

  it('supports abort signal cancellation', async () => {
    const controller = new AbortController();
    controller.abort();

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce((_url, init) => {
      if (init?.signal?.aborted) {
        return Promise.reject(new DOMException('The user aborted a request.', 'AbortError'));
      }
      return Promise.resolve({ ok: true } as Response);
    });

    await expect(
      sendAssistantTurn(
        {
          sessionId: fakeSessionId,
          turnId: 'turn-1',
          requestId: fakeRequestId,
          text: 'halo',
        },
        { signal: controller.signal },
      ),
    ).rejects.toThrow('The user aborted a request.');
  });
});
