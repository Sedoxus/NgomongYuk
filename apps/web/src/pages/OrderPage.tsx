import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AssistantPhase, AssistantTurnResponse, OrderSummary } from '@ngomongyuk/contracts';
import { useVoiceSession } from '../features/session/useVoiceSession';
import { AssistantBubble } from '../features/assistant/AssistantBubble';
import { BotAvatar } from '../features/assistant/BotAvatar';
import {
  deriveBotMode,
  describeBotMode,
  type BotIntroStage,
  type BotModeInput,
} from '../features/assistant/botMode';
import { DebugTextInput } from '../features/assistant/DebugTextInput';
import { useAssistantTurn } from '../features/assistant/useAssistantTurn';
import { useBotIntro } from '../features/assistant/useBotIntro';
import { findNewItemIds } from '../features/order/newItems';
import { shortOrderNumber } from '../features/order/orderNumber';
import { OrderPhaseCard } from '../features/order/OrderPhaseCard';
import { OrderReceipt } from '../features/order/OrderReceipt';
import { OrderSheet, type OrderSheetPeek } from '../features/order/OrderSheet';
import { OrderSteps } from '../features/order/OrderSteps';
import { MicDock } from '../features/voice/MicDock';
import { VoiceCaptions } from '../features/voice/VoiceCaptions';
import { useAsrStream, type AsrFinalEvent } from '../features/voice/useAsrStream';
import { useSpeechSynthesis } from '../features/voice/useSpeechSynthesis';
import { formatRupiah } from '../lib/format';
import { useMediaQuery } from '../lib/useMediaQuery';

type TurnViewState = {
  responseText: string | null;
  needsClarification: boolean;
  order: OrderSummary | null;
  newItemIds: string[];
};

/** Fase yang membuka struk otomatis di HP: pelanggan perlu memeriksa atau melihat nomornya. */
const SHEET_AUTO_OPEN_PHASES: ReadonlySet<AssistantPhase> = new Set([
  'awaiting_confirmation',
  'submitted',
  'cancelled',
]);

type OrderSessionViewProps = {
  sessionId: string | null;
  phase: ReturnType<typeof useVoiceSession>['phase'];
  isSessionLoading: boolean;
  sessionError: string | null;
  introStage: BotIntroStage;
  onRetrySession: () => Promise<void>;
  onStartNewOrder: () => Promise<void>;
  onTurnSuccess: (sessionId: string, response: AssistantTurnResponse) => void;
};

export function OrderPage() {
  const voiceSession = useVoiceSession();
  const { setPhase, startNewOrder } = voiceSession;
  const currentSessionId = useRef(voiceSession.sessionId);
  // Intro bot diputar sekali per pelanggan, bukan setiap kali sesi dibuat ulang.
  const [introRun, setIntroRun] = useState(0);
  const introStage = useBotIntro(introRun);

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

  const handleStartNewOrder = useCallback(async () => {
    setIntroRun((run) => run + 1);
    await startNewOrder();
  }, [startNewOrder]);

  return (
    <OrderSessionView
      key={voiceSession.sessionId ?? 'no-session'}
      sessionId={voiceSession.sessionId}
      phase={voiceSession.phase}
      isSessionLoading={voiceSession.isLoading}
      sessionError={voiceSession.error}
      introStage={introStage}
      onRetrySession={startNewOrder}
      onStartNewOrder={handleStartNewOrder}
      onTurnSuccess={handleTurnSuccess}
    />
  );
}

function OrderSessionView({
  sessionId,
  phase,
  isSessionLoading,
  sessionError,
  introStage,
  onRetrySession,
  onStartNewOrder,
  onTurnSuccess,
}: OrderSessionViewProps) {
  const [turnView, setTurnView] = useState<TurnViewState>({
    responseText: null,
    needsClarification: false,
    order: null,
    newItemIds: [],
  });

  const {
    speak: speakTts,
    cancel: cancelTts,
    isSpeaking: isTtsSpeaking,
    isMuted,
    toggleMute,
    isSupported: isTtsSupported,
  } = useSpeechSynthesis();

  const handleTurnSuccess = useCallback(
    (response: AssistantTurnResponse) => {
      if (!sessionId) return;
      onTurnSuccess(sessionId, response);
      setTurnView((previous) => ({
        responseText: response.responseText,
        needsClarification: response.needsClarification,
        order: response.order,
        newItemIds: findNewItemIds(previous.order, response.order),
      }));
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
    latencyMs,
    isSpeaking: isCustomerSpeaking,
    isProcessing: isAsrProcessing,
    error: asrError,
    start: startAsr,
    stop: stopAsr,
  } = asr;
  const isMicActive = asrState === 'connecting' || asrState === 'listening';
  const isProcessing = isAsrProcessing || isAssistantProcessing;

  // Selama finalizing, koneksi lama masih menunggu teks terakhir. Mic baru
  // baru boleh menyala setelah itu selesai, supaya dua koneksi tidak tumpang tindih.
  const isFinalizing = asrState === 'finalizing';

  const toggleMic = useCallback(() => {
    if (micDisabled || isFinalizing) return;
    cancelTts();
    if (isMicActive) {
      void stopAsr();
    } else {
      void startAsr();
    }
  }, [cancelTts, isFinalizing, isMicActive, micDisabled, startAsr, stopAsr]);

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

  // Di HP struk adalah bottom sheet. Pilihan buka/tutup pelanggan berlaku untuk
  // fase saat itu; begitu fase berganti, sheet mengikuti SHEET_AUTO_OPEN_PHASES.
  const isDesktop = useMediaQuery('(min-width: 1024px)', true);
  const [sheet, setSheet] = useState({ phase, isOpen: false });
  const isSheetOpen =
    sheet.phase === phase ? sheet.isOpen : phase !== null && SHEET_AUTO_OPEN_PHASES.has(phase);

  const botInput: BotModeInput = {
    intro: introStage,
    phase,
    isSessionLoading,
    hasError: Boolean(sessionError) || asrState === 'error' || Boolean(assistantError),
    asrState,
    isCustomerSpeaking,
    isProcessing,
    isAssistantSpeaking: isTtsSpeaking,
    needsClarification: turnView.needsClarification,
  };
  const botMode = deriveBotMode(botInput);
  const botStatus = describeBotMode(botMode, botInput);

  return (
    <div className="relative flex h-full flex-col overflow-hidden bg-night text-night-ink lg:grid lg:grid-cols-[minmax(0,1fr)_440px] lg:grid-rows-[auto_minmax(0,1fr)_auto]">
      <header className="relative z-10 flex flex-none items-center justify-between gap-3 px-4 py-3 lg:col-span-2 lg:border-b lg:border-[#221e25] lg:px-7 lg:py-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid size-9 flex-none place-items-center rounded-[11px] bg-brand text-white shadow-[inset_0_-3px_0_rgb(0_0_0/20%)]"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
              <path d="M9 11v2" />
              <path d="M12 9v6" />
              <path d="M15 11v2" />
            </svg>
          </span>
          <div>
            <p className="hidden font-display text-[19px] leading-none font-semibold tracking-wide sm:block">
              NgomongYuk
            </p>
            <h1 className="sr-only lg:not-sr-only lg:mt-1 lg:text-xs lg:text-night-muted">
              Pesan dengan suara
            </h1>
          </div>
        </div>

        <OrderSteps phase={phase} />

        {isTtsSupported ? (
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full border border-night-edge bg-night-chip px-3 text-sm font-medium text-night-ink transition hover:border-night-muted focus-visible:outline-2 focus-visible:outline-voice"
            aria-label={isMuted ? 'Nyalakan suara asisten' : 'Bisukan suara asisten'}
          >
            {isMuted ? <SpeakerOffIcon /> : <SpeakerIcon />}
            <span className="hidden lg:inline">{isMuted ? 'Bisu' : 'Suara Aktif'}</span>
          </button>
        ) : (
          <span aria-hidden="true" className="w-11" />
        )}
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden lg:contents">
        <section
          aria-label="Asisten suara"
          className="relative flex h-full flex-col items-center overflow-hidden px-4 pb-16 lg:col-start-1 lg:row-start-2 lg:h-auto lg:min-h-0 lg:px-8 lg:pt-3 lg:pb-0"
        >
          <div className="order-spot" aria-hidden="true" />
          <div className="order-floor" aria-hidden="true" />

          <p className="relative z-10 inline-flex flex-none items-center gap-2 rounded-full border border-[#342f37] bg-night-chip px-3.5 py-1.75 text-[13px] font-medium">
            <span
              className="status-dot"
              data-tone={botStatus.tone}
              data-pulse={botStatus.pulse}
              aria-hidden="true"
            />
            {botStatus.label}
          </p>

          <div className="relative z-10 flex w-full flex-none flex-col items-center lg:min-h-0 lg:flex-1 lg:flex-row lg:justify-center lg:gap-3">
            <BotAvatar mode={botMode} />
            <AssistantBubble
              responseText={turnView.responseText}
              needsClarification={turnView.needsClarification}
              error={assistantError}
              isSpeaking={isTtsSpeaking}
              isHidden={introStage === 'enter'}
              isDimmed={isMicActive && (isCustomerSpeaking || isProcessing)}
            />
          </div>

          <VoiceCaptions
            state={asrState}
            partial={partial}
            finals={finals}
            latencyMs={latencyMs}
            isProcessing={isProcessing}
          />
        </section>

        <OrderSheet
          isDesktop={isDesktop}
          isOpen={isSheetOpen}
          onToggle={() => setSheet({ phase, isOpen: !isSheetOpen })}
          onClose={() => setSheet({ phase, isOpen: false })}
          peek={sheetPeek(phase, turnView.order)}
        >
          <OrderReceipt order={turnView.order} phase={phase} newItemIds={turnView.newItemIds} />
          <OrderPhaseCard
            phase={phase}
            isSessionLoading={isSessionLoading}
            sessionError={sessionError}
            onRetrySession={() => void onRetrySession()}
            onStartNewOrder={() => void onStartNewOrder()}
          />
          {import.meta.env.DEV && (
            <DebugTextInput disabled={!isSessionReady || isTerminal} onSubmit={handleDebugSubmit} />
          )}
        </OrderSheet>
      </div>

      <div className="relative z-40 flex flex-none justify-center bg-night px-4 pt-2 pb-3 lg:col-start-1 lg:row-start-3 lg:bg-transparent lg:px-8 lg:pt-0 lg:pb-7">
        <MicDock
          state={asrState}
          isSpeaking={isCustomerSpeaking}
          isProcessing={isProcessing}
          isAssistantSpeaking={isTtsSpeaking}
          error={asrError}
          disabled={micDisabled || isFinalizing}
          isTerminal={isTerminal}
          onToggle={toggleMic}
        />
      </div>
    </div>
  );
}

/** Ringkasan struk yang terlihat saat bottom sheet tertutup di HP. */
function sheetPeek(phase: AssistantPhase | null, order: OrderSummary | null): OrderSheetPeek {
  if (phase === 'submitted') {
    return {
      tone: 'done',
      icon: 'check',
      title: 'Pesanan terkirim',
      subtitle: order?.orderNumber
        ? `Nomor pesanan ${shortOrderNumber(order.orderNumber)}`
        : 'Lihat struk',
    };
  }
  if (phase === 'awaiting_confirmation') {
    return {
      tone: 'confirm',
      icon: 'mic',
      title: 'Sudah benar?',
      subtitle: 'Katakan “iya, kirim”',
    };
  }
  if (phase === 'cancelled') {
    return {
      tone: 'neutral',
      icon: 'bag',
      title: 'Dibatalkan',
      subtitle: 'Ketuk untuk memulai lagi',
    };
  }

  const itemCount = order?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;
  if (order && itemCount > 0) {
    return {
      tone: 'neutral',
      icon: 'bag',
      title: `${itemCount} item`,
      subtitle: `Total ${formatRupiah(order.totalAmountRupiah)}`,
    };
  }
  return {
    tone: 'neutral',
    icon: 'bag',
    title: 'Struk masih kosong',
    subtitle: 'Pesanan Anda muncul di sini',
  };
}

function SpeakerIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5L6 9H3v6h3l5 4V5z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </svg>
  );
}

function SpeakerOffIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5L6 9H3v6h3l5 4V5z" />
      <path d="M22 9l-6 6" />
      <path d="M16 9l6 6" />
    </svg>
  );
}
