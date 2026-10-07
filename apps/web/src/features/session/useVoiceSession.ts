import { useCallback, useEffect, useRef, useState } from 'react';
import type { AssistantPhase } from '@ngomongyuk/contracts';
import { createSession } from './client';

export const VOICE_SESSION_STORAGE_KEY = 'ngomongyuk_voice_session';

type StoredSession = {
  sessionId: string;
  phase: AssistantPhase;
};

export type VoiceSessionState = {
  sessionId: string | null;
  phase: AssistantPhase | null;
  isLoading: boolean;
  error: string | null;
  startNewOrder: () => Promise<void>;
  setPhase: (phase: AssistantPhase) => void;
};

export function useVoiceSession(): VoiceSessionState {
  const [sessionId, setSessionId] = useState<string | null>(() => {
    try {
      const stored = sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as StoredSession;
        return parsed.sessionId ?? null;
      }
    } catch {
      // sessionStorage unavailable or corrupted
    }
    return null;
  });

  const [phase, setPhaseState] = useState<AssistantPhase | null>(() => {
    try {
      const stored = sessionStorage.getItem(VOICE_SESSION_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored) as StoredSession;
        return parsed.phase ?? 'collecting';
      }
    } catch {
      // sessionStorage unavailable or corrupted
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(sessionId === null);
  const [error, setError] = useState<string | null>(null);

  const initializingRef = useRef(false);

  const saveSession = useCallback((response: Awaited<ReturnType<typeof createSession>>) => {
    sessionStorage.setItem(
      VOICE_SESSION_STORAGE_KEY,
      JSON.stringify({ sessionId: response.sessionId, phase: response.phase }),
    );
    setSessionId(response.sessionId);
    setPhaseState(response.phase);
    setError(null);
  }, []);

  const recordSessionError = useCallback((err: unknown) => {
    setError(err instanceof Error ? err.message : 'Gagal membuat sesi suara.');
  }, []);

  const finishSessionInitialization = useCallback(() => {
    setIsLoading(false);
    initializingRef.current = false;
  }, []);

  const startNewOrder = useCallback(async () => {
    if (initializingRef.current) return;
    initializingRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      saveSession(await createSession());
    } catch (err) {
      recordSessionError(err);
    } finally {
      finishSessionInitialization();
    }
  }, [finishSessionInitialization, recordSessionError, saveSession]);

  const setPhase = useCallback(
    (newPhase: AssistantPhase) => {
      setPhaseState(newPhase);
      if (sessionId) {
        sessionStorage.setItem(
          VOICE_SESSION_STORAGE_KEY,
          JSON.stringify({ sessionId, phase: newPhase }),
        );
      }
    },
    [sessionId],
  );

  useEffect(() => {
    if (sessionId || initializingRef.current) return;

    initializingRef.current = true;
    void createSession()
      .then(saveSession)
      .catch(recordSessionError)
      .finally(finishSessionInitialization);
  }, [finishSessionInitialization, recordSessionError, saveSession, sessionId]);

  return {
    sessionId,
    phase,
    isLoading,
    error,
    startNewOrder,
    setPhase,
  };
}
