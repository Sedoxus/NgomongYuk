import type { StreamState } from './useAsrStream';

type TranscriptPanelProps = {
  state: StreamState;
  partial: string;
  finals: string[];
  isSpeaking: boolean;
  isProcessing: boolean;
  error: string | null;
  micDisabled: boolean;
  onToggleMic: () => void;
};

function statusText({
  state,
  isSpeaking,
  isProcessing,
  error,
}: Pick<TranscriptPanelProps, 'state' | 'isSpeaking' | 'isProcessing' | 'error'>): string {
  if (state === 'connecting') return 'Meminta izin mikrofon...';
  if (state === 'error') return error ? 'Mikrofon bermasalah' : 'Koneksi mikrofon terputus';
  if (isProcessing) return 'Memproses ucapan...';
  if (isSpeaking) return 'Suara terdeteksi';
  if (state === 'listening') return 'Mendengarkan pesanan Anda';
  return 'Tekan mikrofon untuk mulai';
}

export function TranscriptPanel({
  state,
  partial,
  finals,
  isSpeaking,
  isProcessing,
  error,
  micDisabled,
  onToggleMic,
}: TranscriptPanelProps) {
  const isActive = state === 'connecting' || state === 'listening';
  const status = statusText({ state, isSpeaking, isProcessing, error });

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="flex flex-wrap items-center gap-4 border-b border-line px-5 py-4 sm:px-6">
        <button
          type="button"
          onClick={onToggleMic}
          disabled={micDisabled}
          className="voice-ring shrink-0 disabled:cursor-not-allowed disabled:opacity-50"
          data-active={isActive}
          data-speaking={isActive && isSpeaking}
          aria-label={isActive ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
          aria-pressed={isActive}
          title={isActive ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
        >
          <span className="voice-ring__inner" aria-hidden="true">
            <svg
              width="26"
              height="26"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0 0 14 0" />
              <line x1="12" y1="18" x2="12" y2="21" />
            </svg>
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-medium tracking-wide text-ink">
            Pesan dengan suara
          </h2>
          <p aria-live="polite" className="mt-1 text-sm text-ink-muted">
            {status}
          </p>
          {error && (
            <p role="alert" className="mt-2 text-sm text-brand">
              {error}
            </p>
          )}
        </div>
      </div>

      <div aria-live="polite" className="min-h-44 px-5 py-5 sm:px-6">
        <h3 className="font-display text-base font-medium tracking-wide text-ink">
          Yang kami dengar
        </h3>
        {finals.length === 0 && !partial ? (
          <p className="mt-4 rounded-lg border border-dashed border-line px-4 py-8 text-center text-sm text-ink-faint">
            {state === 'connecting'
              ? 'Menyiapkan mikrofon...'
              : state === 'listening'
                ? 'Silakan sebutkan pesanan Anda.'
                : 'Hasil ucapan akan tampil di sini.'}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {finals.map((text, index) => (
              <div key={`${index}-${text}`}>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-faint">
                  Ucapan selesai
                </p>
                <p className="mt-1 rounded-lg bg-canvas px-3 py-2 text-sm leading-6 text-ink">
                  {text}
                </p>
              </div>
            ))}
            {partial && (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-listening-dark">
                  Ucapan sementara
                </p>
                <p className="mt-1 rounded-lg border border-listening/20 bg-listening-soft px-3 py-2 text-sm leading-6 text-listening-dark">
                  {partial}
                </p>
              </div>
            )}
            {isProcessing && (
              <p className="text-xs text-ink-faint">Sedang memproses ucapan terbaru...</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
