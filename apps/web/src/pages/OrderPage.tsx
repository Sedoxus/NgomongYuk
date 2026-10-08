import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AssistantTurnResponse, OrderSummary } from '@ngomongyuk/contracts';
import { useVoiceSession } from '../features/session/useVoiceSession';
import { MenuGrid } from '../features/menu/MenuGrid';
import { useMenu } from '../features/menu/useMenu';
import { AssistantResponse } from '../features/assistant/AssistantResponse';
import { DebugTextInput } from '../features/assistant/DebugTextInput';
import { useAssistantTurn } from '../features/assistant/useAssistantTurn';
import { OrderPhaseBanner } from '../features/order/OrderPhaseBanner';
import { OrderSummaryCard } from '../features/order/OrderSummaryCard';
import { TranscriptPanel } from '../features/voice/TranscriptPanel';
import { useAsrStream, type AsrFinalEvent } from '../features/voice/useAsrStream';
import { useSpeechSynthesis } from '../features/voice/useSpeechSynthesis';

type TurnViewState = {
  responseText: string | null;
  needsClarification: boolean;
  order: OrderSummary | null;
};

type OrderSessionViewProps = {
  sessionId: string | null;
  phase: ReturnType<typeof useVoiceSession>['phase'];
  isSessionLoading: boolean;
  sessionError: string | null;
  startNewOrder: () => Promise<void>;
  menu: ReturnType<typeof useMenu>;
  onTurnSuccess: (sessionId: string, response: AssistantTurnResponse) => void;
};

export function OrderPage() {
  const voiceSession = useVoiceSession();
  const menu = useMenu();
  const { setPhase } = voiceSession;
  const currentSessionId = useRef(voiceSession.sessionId);

  useLayoutEffect(() => {
    currentSessionId.current = voiceSession.sessionId;
  }, [voiceSession.sessionId]);

  const handleTurnSuccess = useCallback(
    (turnSessionId: string, response: AssistantTurnResponse) => {
      if (currentSessionId.current !== turnSessionId) return;
      setPhase(response.phase);
    },
    [setPhase],
  );

  return (
    <OrderSessionView
      key={voiceSession.sessionId ?? 'no-session'}
      sessionId={voiceSession.sessionId}
      phase={voiceSession.phase}
      isSessionLoading={voiceSession.isLoading}
      sessionError={voiceSession.error}
      startNewOrder={voiceSession.startNewOrder}
      menu={menu}
      onTurnSuccess={handleTurnSuccess}
    />
  );
}

function OrderSessionView({
  sessionId,
  phase,
  isSessionLoading,
  sessionError,
  startNewOrder,
  menu,
  onTurnSuccess,
}: OrderSessionViewProps) {
  const [turnView, setTurnView] = useState<TurnViewState>({
    responseText: null,
    needsClarification: false,
    order: null,
  });

  const {
    speak: speakTts,
    cancel: cancelTts,
    isMuted,
    toggleMute,
    isSupported: isTtsSupported,
  } = useSpeechSynthesis();

  const handleTurnSuccess = useCallback(
    (response: AssistantTurnResponse) => {
      if (!sessionId) return;
      onTurnSuccess(sessionId, response);
      setTurnView({
        responseText: response.responseText,
        needsClarification: response.needsClarification,
        order: response.order,
      });
      if (response.responseText) {
        speakTts(response.responseText);
      }
    },
    [onTurnSuccess, sessionId, speakTts],
  );

  const assistantTurn = useAssistantTurn({
    sessionId,
    onTurnSuccess: handleTurnSuccess,
  });
  const { submitTurn, isProcessing: isAssistantProcessing, error: assistantError } = assistantTurn;
  const isTerminal = phase === 'submitted' || phase === 'cancelled';
  const isSessionReady = Boolean(sessionId) && !isSessionLoading;
  const micDisabled = !isSessionReady || isTerminal;

  const handleFinal = useCallback(
    (event: AsrFinalEvent) => {
      if (!sessionId || isSessionLoading || isTerminal) return;
      void submitTurn(event.text, event.turn_id, event.connectionId);
    },
    [isSessionLoading, isTerminal, sessionId, submitTurn],
  );

  const asr = useAsrStream({
    onFinal: handleFinal,
    onBargeIn: cancelTts,
  });
  const {
    state: asrState,
    partial,
    finals,
    isSpeaking,
    isProcessing: isAsrProcessing,
    error: asrError,
    start: startAsr,
    stop: stopAsr,
  } = asr;
  const isMicActive = asrState === 'connecting' || asrState === 'listening';

  const toggleMic = useCallback(() => {
    if (micDisabled) return;
    cancelTts();
    if (isMicActive) {
      void stopAsr();
    } else {
      void startAsr();
    }
  }, [cancelTts, isMicActive, micDisabled, startAsr, stopAsr]);

  const handleDebugSubmit = useCallback(
    async (text: string) => {
      if (!sessionId || isSessionLoading || isTerminal) return;
      cancelTts();
      await submitTurn(text, `debug-${crypto.randomUUID()}`, 'debug-input');
    },
    [cancelTts, isSessionLoading, isTerminal, sessionId, submitTurn],
  );

  useEffect(() => {
    if (isTerminal) {
      void stopAsr();
      cancelTts();
    }
  }, [cancelTts, isTerminal, stopAsr]);

  return (
    <main className="mx-auto grid h-full w-full max-w-7xl grid-cols-1 content-start gap-5 overflow-y-auto p-4 sm:p-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(19rem,0.9fr)]">
      <section className="min-w-0 space-y-5">
        <header className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-dark">
              NgomongYuk
            </p>
            <h1 className="mt-1 font-display text-2xl font-medium tracking-wide text-ink sm:text-3xl">
              Pesan sekarang
            </h1>
          </div>
          {isTtsSupported && (
            <button
              type="button"
              onClick={toggleMute}
              className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink transition hover:border-ink focus-visible:outline-2 focus-visible:outline-ink"
              aria-label={isMuted ? 'Nyalakan suara asisten' : 'Bisukan suara asisten'}
            >
              <span>{isMuted ? '🔇 Bisu' : '🔊 Suara Aktif'}</span>
            </button>
          )}
        </header>

        <OrderPhaseBanner
          phase={phase}
          isSessionLoading={isSessionLoading}
          sessionError={sessionError}
          onRetrySession={() => void startNewOrder()}
        />

        <TranscriptPanel
          state={asrState}
          partial={partial}
          finals={finals}
          isSpeaking={isSpeaking}
          isProcessing={isAsrProcessing || isAssistantProcessing}
          error={asrError}
          micDisabled={micDisabled}
          onToggleMic={toggleMic}
        />

        <AssistantResponse
          responseText={turnView.responseText}
          needsClarification={turnView.needsClarification}
          error={assistantError}
        />

        {import.meta.env.DEV && (
          <DebugTextInput disabled={!isSessionReady || isTerminal} onSubmit={handleDebugSubmit} />
        )}

        <section
          aria-labelledby="order-menu-title"
          className="rounded-xl border border-line bg-surface p-5 sm:p-6"
        >
          <h2
            id="order-menu-title"
            className="mb-4 font-display text-xl font-medium tracking-wide text-brand"
          >
            Menu
          </h2>
          {menu.isLoading ? (
            <p role="status" className="text-sm text-ink-muted">
              Memuat menu...
            </p>
          ) : menu.error ? (
            <div role="alert" className="space-y-3 text-sm text-brand">
              <p>{menu.error}</p>
              <button
                type="button"
                onClick={menu.retry}
                className="rounded-lg border border-current px-3 py-2 font-semibold"
              >
                Coba muat menu lagi
              </button>
            </div>
          ) : menu.menu && menu.menu.items.length > 0 ? (
            <MenuGrid categories={menu.menu.categories} items={menu.menu.items} />
          ) : (
            <p className="text-sm text-ink-faint">Menu belum tersedia.</p>
          )}
        </section>
      </section>

      <aside className="min-w-0">
        <OrderSummaryCard
          order={turnView.order}
          phase={phase}
          isStartingNewOrder={isSessionLoading}
          onStartNewOrder={() => void startNewOrder()}
        />
      </aside>
    </main>
  );
}
