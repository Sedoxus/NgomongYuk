import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSession } from '../src/features/session/client';
import { useVoiceSession } from '../src/features/session/useVoiceSession';
import { useAssistantTurn } from '../src/features/assistant/useAssistantTurn';
import * as assistantClient from '../src/features/assistant/client';
import type { AssistantTurnResponse } from '@ngomongyuk/contracts';

describe('voice session and assistant turn hooks', () => {
  const fakeSessionId = '11111111-1111-4111-8111-111111111111';
  const newSessionId = '22222222-2222-4222-8222-222222222222';

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  describe('createSession client', () => {
    it('creates session through POST /api/sessions and validates response', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          sessionId: fakeSessionId,
          phase: 'collecting',
        }),
      } as Response);

      const result = await createSession();

      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/sessions',
        expect.objectContaining({
          method: 'POST',
        }),
      );
      expect(result.sessionId).toBe(fakeSessionId);
      expect(result.phase).toBe('collecting');
    });
  });

  describe('useVoiceSession hook', () => {
    it('creates session on initial mount and stores in sessionStorage', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          sessionId: fakeSessionId,
          phase: 'collecting',
        }),
      } as Response);

      const { result } = renderHook(() => useVoiceSession());

      await waitFor(() => {
        expect(result.current.sessionId).toBe(fakeSessionId);
      });
      expect(result.current.phase).toBe('collecting');
      expect(sessionStorage.getItem('ngomongyuk_voice_session')).toContain(fakeSessionId);
    });

    it('restores existing session from sessionStorage without creating new one', async () => {
      sessionStorage.setItem(
        'ngomongyuk_voice_session',
        JSON.stringify({ sessionId: fakeSessionId, phase: 'collecting' }),
      );
      const fetchSpy = vi.spyOn(globalThis, 'fetch');

      const { result } = renderHook(() => useVoiceSession());

      expect(result.current.sessionId).toBe(fakeSessionId);
      expect(result.current.phase).toBe('collecting');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('startNewOrder clears old session and fetches a new session', async () => {
      sessionStorage.setItem(
        'ngomongyuk_voice_session',
        JSON.stringify({ sessionId: fakeSessionId, phase: 'submitted' }),
      );

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({
          sessionId: newSessionId,
          phase: 'collecting',
        }),
      } as Response);

      const { result } = renderHook(() => useVoiceSession());
      expect(result.current.sessionId).toBe(fakeSessionId);

      await act(async () => {
        await result.current.startNewOrder();
      });

      expect(result.current.sessionId).toBe(newSessionId);
      expect(result.current.phase).toBe('collecting');
      expect(sessionStorage.getItem('ngomongyuk_voice_session')).toContain(newSessionId);
    });

    it('keeps the current session when starting a new order fails', async () => {
      sessionStorage.setItem(
        'ngomongyuk_voice_session',
        JSON.stringify({ sessionId: fakeSessionId, phase: 'submitted' }),
      );

      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
        ok: false,
        status: 503,
        statusText: 'Service Unavailable',
        json: async () => ({ message: 'API unavailable' }),
      } as Response);

      const { result } = renderHook(() => useVoiceSession());

      await act(async () => {
        await result.current.startNewOrder();
      });

      expect(result.current.sessionId).toBe(fakeSessionId);
      expect(result.current.phase).toBe('submitted');
      expect(sessionStorage.getItem('ngomongyuk_voice_session')).toBe(
        JSON.stringify({ sessionId: fakeSessionId, phase: 'submitted' }),
      );
      expect(result.current.error).toBe('API unavailable');
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('useAssistantTurn hook', () => {
    const makeFakeResponse = (turnId: string, text: string): AssistantTurnResponse => ({
      turnId,
      prediction: {
        text,
        normalized: text,
        tokens: [text],
        intent: 'add_order',
        confidence: 0.95,
        slots: [],
        tags: ['O'],
        needs_review: false,
        engine: 'rules',
      },
      executedTool: 'add_items',
      phase: 'collecting',
      responseText: `Diproses: ${text}`,
      order: null,
      needsClarification: false,
    });

    it('generates a new unique UUID requestId per final turn and sends turn', async () => {
      const sendSpy = vi
        .spyOn(assistantClient, 'sendAssistantTurn')
        .mockResolvedValue(makeFakeResponse('turn-1', 'satu ayam'));

      const { result } = renderHook(() => useAssistantTurn({ sessionId: fakeSessionId }));

      let response: AssistantTurnResponse | null = null;
      await act(async () => {
        response = await result.current.submitTurn('satu ayam', 'turn-1', 'asr-connection-1');
      });

      expect(sendSpy).toHaveBeenCalledOnce();
      const callArg = sendSpy.mock.calls[0][0];
      expect(callArg.sessionId).toBe(fakeSessionId);
      expect(callArg.turnId).toBe('turn-1');
      expect(callArg.text).toBe('satu ayam');
      // Valid UUID v4 check:
      expect(callArg.requestId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
      );
      expect(response?.turnId).toBe('turn-1');
    });

    it('serializes concurrent turn submissions in FIFO order without overlapping', async () => {
      const callLog: string[] = [];
      let resolveFirst: ((res: AssistantTurnResponse) => void) | null = null;

      vi.spyOn(assistantClient, 'sendAssistantTurn').mockImplementation((req) => {
        callLog.push(`start:${req.turnId}`);
        if (req.turnId === 'turn-1') {
          return new Promise<AssistantTurnResponse>((resolve) => {
            resolveFirst = (val) => {
              callLog.push(`end:${req.turnId}`);
              resolve(val);
            };
          });
        }
        callLog.push(`end:${req.turnId}`);
        return Promise.resolve(makeFakeResponse(req.turnId, req.text));
      });

      const { result } = renderHook(() => useAssistantTurn({ sessionId: fakeSessionId }));

      // Submit turn-1 and turn-2 almost simultaneously
      let p1: Promise<AssistantTurnResponse | null>;
      let p2: Promise<AssistantTurnResponse | null>;

      act(() => {
        p1 = result.current.submitTurn('pesanan satu', 'turn-1', 'asr-connection-1');
        p2 = result.current.submitTurn('pesanan dua', 'turn-2', 'asr-connection-1');
      });

      // At this point, turn-1 has started, turn-2 should wait in queue
      await waitFor(() => {
        expect(callLog).toEqual(['start:turn-1']);
      });

      // Resolve turn-1
      await act(async () => {
        resolveFirst!(makeFakeResponse('turn-1', 'pesanan satu'));
        await Promise.all([p1, p2]);
      });

      // Now turn-1 finishes, then turn-2 starts and finishes
      expect(callLog).toEqual(['start:turn-1', 'end:turn-1', 'start:turn-2', 'end:turn-2']);
    });

    it('submits a duplicate final turn only once while the original is in flight', async () => {
      const expectedResponse = makeFakeResponse('turn-1', 'satu ayam');
      let resolveRequest: ((response: AssistantTurnResponse) => void) | undefined;
      let requestCount = 0;
      const sendSpy = vi.spyOn(assistantClient, 'sendAssistantTurn').mockImplementation(() => {
        requestCount += 1;
        if (requestCount > 1) return Promise.resolve(expectedResponse);
        return new Promise<AssistantTurnResponse>((resolve) => {
          resolveRequest = resolve;
        });
      });

      const { result } = renderHook(() => useAssistantTurn({ sessionId: fakeSessionId }));

      let firstSubmission: Promise<AssistantTurnResponse | null>;
      let duplicateSubmission: Promise<AssistantTurnResponse | null>;
      act(() => {
        firstSubmission = result.current.submitTurn('satu ayam', 'turn-1', 'asr-connection-1');
        duplicateSubmission = result.current.submitTurn('satu ayam', 'turn-1', 'asr-connection-1');
      });

      await waitFor(() => {
        expect(sendSpy).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        resolveRequest?.(expectedResponse);
        const responses = await Promise.all([firstSubmission, duplicateSubmission]);
        expect(responses).toEqual([expectedResponse, expectedResponse]);
      });

      expect(sendSpy).toHaveBeenCalledTimes(1);
    });

    it('does not drop a new turn when an ASR reconnect reuses the turnId', async () => {
      let resolveFirstRequest: ((response: AssistantTurnResponse) => void) | undefined;
      const sendSpy = vi
        .spyOn(assistantClient, 'sendAssistantTurn')
        .mockImplementation((request) => {
          if (request.text === 'dua ayam') {
            return new Promise<AssistantTurnResponse>((resolve) => {
              resolveFirstRequest = resolve;
            });
          }
          return Promise.resolve(makeFakeResponse(request.turnId, request.text));
        });

      const { result } = renderHook(() => useAssistantTurn({ sessionId: fakeSessionId }));

      let firstSubmission: Promise<AssistantTurnResponse | null>;
      let reconnectedSubmission: Promise<AssistantTurnResponse | null>;
      act(() => {
        firstSubmission = result.current.submitTurn('dua ayam', '0', 'asr-connection-1');
        reconnectedSubmission = result.current.submitTurn('dua cola', '0', 'asr-connection-2');
      });

      await waitFor(() => {
        expect(sendSpy).toHaveBeenCalledTimes(1);
      });

      await act(async () => {
        resolveFirstRequest?.(makeFakeResponse('0', 'dua ayam'));
        await Promise.all([firstSubmission, reconnectedSubmission]);
      });

      expect(sendSpy).toHaveBeenCalledTimes(2);
      expect(sendSpy.mock.calls.map(([request]) => request.text)).toEqual(['dua ayam', 'dua cola']);
      expect(sendSpy.mock.calls.map(([request]) => request.turnId)).toEqual(['0', '0']);
    });
  });
});
