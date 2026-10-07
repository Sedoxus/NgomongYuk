import { useCallback, useRef, useState } from 'react';
import type { AssistantTurnResponse } from '@ngomongyuk/contracts';
import { sendAssistantTurn } from './client';

export type UseAssistantTurnOptions = {
  sessionId: string | null;
  onTurnSuccess?: (response: AssistantTurnResponse) => void;
  onTurnError?: (error: Error) => void;
};

export type UseAssistantTurnState = {
  isProcessing: boolean;
  lastResponse: AssistantTurnResponse | null;
  error: string | null;
  submitTurn: (
    text: string,
    turnId: string,
    connectionId: string,
  ) => Promise<AssistantTurnResponse | null>;
};

export function useAssistantTurn({
  sessionId,
  onTurnSuccess,
  onTurnError,
}: UseAssistantTurnOptions): UseAssistantTurnState {
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [lastResponse, setLastResponse] = useState<AssistantTurnResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Queue chain to ensure strictly serial execution (FIFO)
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const inFlightTurnsRef = useRef(new Map<string, Promise<AssistantTurnResponse | null>>());

  const submitTurn = useCallback(
    async (
      text: string,
      turnId: string,
      connectionId: string,
    ): Promise<AssistantTurnResponse | null> => {
      if (!sessionId) {
        const err = new Error('Session belum tersedia. Mohon tunggu sesi terhubung.');
        setError(err.message);
        onTurnError?.(err);
        return null;
      }

      const turnKey = JSON.stringify([sessionId, connectionId, turnId]);
      const existingSubmission = inFlightTurnsRef.current.get(turnKey);
      if (existingSubmission) return existingSubmission;

      const execute = async (): Promise<AssistantTurnResponse> => {
        setIsProcessing(true);
        setError(null);
        try {
          const requestId = crypto.randomUUID();
          const response = await sendAssistantTurn({
            sessionId,
            turnId,
            requestId,
            text,
          });
          setLastResponse(response);
          onTurnSuccess?.(response);
          return response;
        } catch (err) {
          const errorInstance = err instanceof Error ? err : new Error(String(err));
          setError(errorInstance.message);
          onTurnError?.(errorInstance);
          throw errorInstance;
        } finally {
          setIsProcessing(false);
        }
      };

      const chainedPromise = queueRef.current.then(execute);
      queueRef.current = chainedPromise.catch(() => {});

      const submission = chainedPromise
        .catch(() => null)
        .finally(() => {
          if (inFlightTurnsRef.current.get(turnKey) === submission) {
            inFlightTurnsRef.current.delete(turnKey);
          }
        });
      inFlightTurnsRef.current.set(turnKey, submission);

      return submission;
    },
    [sessionId, onTurnSuccess, onTurnError],
  );

  return {
    isProcessing,
    lastResponse,
    error,
    submitTurn,
  };
}
