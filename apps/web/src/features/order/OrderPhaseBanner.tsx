import type { AssistantPhase } from '@ngomongyuk/contracts';

type OrderPhaseBannerProps = {
  phase: AssistantPhase | null;
  isSessionLoading: boolean;
  sessionError: string | null;
  onRetrySession: () => void;
};

const PHASE_COPY: Record<AssistantPhase, { title: string; description: string }> = {
  collecting: {
    title: 'Pesanan sedang dikumpulkan',
    description: 'Sebutkan menu yang ingin dipesan. Perubahan akan langsung terlihat di ringkasan.',
  },
  awaiting_confirmation: {
    title: 'Periksa pesanan Anda',
    description: 'Katakan iya, kirim untuk mengonfirmasi pesanan.',
  },
  submitted: {
    title: 'Pesanan sudah dikirim ke dapur',
    description:
      'Nomor pesanan Anda ada di ringkasan. Tekan Mulai Pesanan Baru untuk memesan lagi.',
  },
  cancelled: {
    title: 'Pesanan dibatalkan',
    description: 'Anda bisa memulai pesanan baru dari ringkasan.',
  },
};

export function OrderPhaseBanner({
  phase,
  isSessionLoading,
  sessionError,
  onRetrySession,
}: OrderPhaseBannerProps) {
  if (sessionError) {
    return (
      <section
        role="alert"
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-brand"
      >
        <span>{sessionError}</span>
        <button
          type="button"
          onClick={onRetrySession}
          className="rounded-lg border border-current px-3 py-2 font-semibold"
        >
          Coba lagi
        </button>
      </section>
    );
  }

  if (isSessionLoading || !phase) {
    return (
      <section
        aria-live="polite"
        className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-muted"
      >
        Menyiapkan sesi pesanan...
      </section>
    );
  }

  const copy = PHASE_COPY[phase];
  return (
    <section
      aria-live="polite"
      className={`rounded-xl border p-4 ${phase === 'awaiting_confirmation' ? 'border-amber/50 bg-amber/10' : 'border-line bg-surface'}`}
    >
      <h2 className="font-display text-lg font-medium text-ink">{copy.title}</h2>
      <p className="mt-1 text-sm leading-6 text-ink-muted">{copy.description}</p>
    </section>
  );
}
