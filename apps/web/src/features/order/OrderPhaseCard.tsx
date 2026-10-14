import type { AssistantPhase } from '@ngomongyuk/contracts';

const PHASE_COPY: Record<AssistantPhase, { title: string; description: string; tone: string }> = {
  collecting: {
    title: 'Pesanan sedang dikumpulkan',
    description: 'Sebutkan menu yang ingin dipesan. Perubahan akan langsung terlihat di struk.',
    tone: 'border-night-line bg-night-chip',
  },
  awaiting_confirmation: {
    title: 'Periksa pesanan Anda',
    description: 'Katakan “iya, kirim” untuk mengonfirmasi pesanan.',
    tone: 'border-confirm-line bg-confirm-deep',
  },
  submitted: {
    title: 'Pesanan sudah dikirim ke dapur',
    description: 'Nomor pesanan Anda ada di struk. Tekan Mulai Pesanan Baru untuk memesan lagi.',
    tone: 'border-done-line bg-done-deep',
  },
  cancelled: {
    title: 'Pesanan dibatalkan',
    description: 'Anda bisa memulai pesanan baru.',
    tone: 'border-night-edge bg-night-chip',
  },
};

const TITLE_CLASS: Partial<Record<AssistantPhase, string>> = {
  awaiting_confirmation: 'text-confirm',
  submitted: 'text-done',
};

type OrderPhaseCardProps = {
  phase: AssistantPhase | null;
  isSessionLoading: boolean;
  sessionError: string | null;
  onRetrySession: () => void;
  onStartNewOrder: () => void;
};

/** Apa yang perlu dilakukan pelanggan sekarang, sesuai fase pesanan. */
export function OrderPhaseCard({
  phase,
  isSessionLoading,
  sessionError,
  onRetrySession,
  onStartNewOrder,
}: OrderPhaseCardProps) {
  if (sessionError) {
    return (
      <section
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-alert-line bg-alert-deep px-[18px] py-4 text-sm text-alert"
      >
        <span>{sessionError}</span>
        <button
          type="button"
          onClick={onRetrySession}
          className="min-h-11 rounded-xl border border-alert px-4 font-semibold text-[#ffb3bd]"
        >
          Coba lagi
        </button>
      </section>
    );
  }

  if (!phase) {
    return (
      <section
        aria-live="polite"
        className="rounded-[18px] border border-night-line bg-night-chip px-[18px] py-4 text-sm text-night-muted"
      >
        Menyiapkan sesi pesanan...
      </section>
    );
  }

  const copy = PHASE_COPY[phase];
  const canStartNewOrder = phase === 'submitted' || phase === 'cancelled';

  return (
    <section aria-live="polite" className={`rounded-[18px] border px-[18px] py-4 ${copy.tone}`}>
      <div className="flex items-start gap-3">
        {phase === 'awaiting_confirmation' && (
          <svg
            className="mt-0.5 flex-none animate-pulse text-amber"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
          </svg>
        )}
        <div>
          <h3
            className={`font-display text-lg font-medium tracking-wide ${TITLE_CLASS[phase] ?? 'text-night-ink'}`}
          >
            {copy.title}
          </h3>
          <p className="mt-1 text-sm leading-normal text-[#d8cfc9]">{copy.description}</p>
        </div>
      </div>
      {canStartNewOrder && (
        <button
          type="button"
          onClick={onStartNewOrder}
          disabled={isSessionLoading}
          className="mt-3.5 min-h-13 w-full rounded-[14px] bg-brand px-4 text-base font-semibold text-white transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-60"
        >
          {isSessionLoading ? 'Menyiapkan pesanan baru...' : 'Mulai Pesanan Baru'}
        </button>
      )}
    </section>
  );
}
