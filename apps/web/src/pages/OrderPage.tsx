import { useAsrStream } from '../features/voice/useAsrStream';

export function OrderPage() {
  const { state, partial, finals, isSpeaking, isProcessing, error, start, stop } = useAsrStream();
  const isActive = state === 'listening' || state === 'connecting';

  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-y-auto p-4 sm:p-6">
      <MenuOverview />

      <VoicePanel
        state={state}
        active={isActive}
        speaking={isSpeaking}
        processing={isProcessing}
        partial={partial}
        finals={finals}
        error={error}
        onToggle={() => (isActive ? void stop() : void start())}
      />
    </div>
  );
}

function MenuOverview() {
  return (
    <section className="w-full max-w-2xl rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-xl font-medium tracking-wide text-brand">Menu Overview</h2>
      <div className="mt-4 flex h-40 items-center justify-center rounded-lg border border-dashed border-line px-4 text-center text-sm text-ink-faint sm:h-48">
        Daftar menu tampil di sini
      </div>
    </section>
  );
}

function VoicePanel({
  state,
  active,
  speaking,
  processing,
  partial,
  finals,
  error,
  onToggle,
}: {
  state: string;
  active: boolean;
  speaking: boolean;
  processing: boolean;
  partial: string;
  finals: string[];
  error: string | null;
  onToggle: () => void;
}) {
  const status = error
    ? 'Terjadi gangguan'
    : state === 'connecting'
      ? 'Menyambungkan mikrofon'
      : speaking
        ? 'Suara terdeteksi'
        : processing
          ? 'Memproses ucapan'
          : active
            ? 'Siap mendengarkan'
            : 'Tekan untuk mulai';

  return (
    <section className="grid w-full max-w-2xl overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-[220px_1fr]">
      <div className="flex flex-col items-center justify-center px-6 py-7 text-center">
        <h2 className="font-display text-xl font-medium tracking-wide text-ink">
          Pesan dengan suara
        </h2>
        <p className="mt-1 min-h-5 text-sm text-ink-muted" aria-live="polite">
          {status}
        </p>

        <MicButton active={active} speaking={speaking} onClick={onToggle} />

        <p className="mt-3 text-xs leading-5 text-ink-faint">
          {active ? 'Tekan lagi untuk berhenti' : 'Ucapan sebelumnya tetap tersimpan'}
        </p>
      </div>

      <TranscriptPanel
        state={state}
        partial={partial}
        finals={finals}
        processing={processing}
        error={error}
      />
    </section>
  );
}

function MicButton({
  active,
  speaking,
  onClick,
}: {
  active: boolean;
  speaking: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="voice-ring mt-5"
      data-active={active}
      data-speaking={active && speaking}
      aria-label={active ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
      aria-pressed={active}
      title={active ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
    >
      <span className="voice-ring__inner" aria-hidden="true">
        <svg
          width="30"
          height="30"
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
  );
}

function TranscriptPanel({
  state,
  partial,
  finals,
  processing,
  error,
}: {
  state: string;
  partial: string;
  finals: string[];
  processing: boolean;
  error: string | null;
}) {
  const hasTranscript = partial.length > 0 || finals.length > 0;

  return (
    <div
      className="min-h-64 border-t border-line px-5 py-6 md:border-t-0 md:border-l md:px-6"
      aria-live="polite"
    >
      <h3 className="font-display text-lg font-medium tracking-wide text-ink">Yang kami dengar</h3>

      {error ? (
        <p className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm leading-6 text-brand">{error}</p>
      ) : hasTranscript ? (
        <div className="mt-4 space-y-3">
          {finals.map((text, index) => {
            const distanceFromLatest = finals.length - index - 1;
            const tone =
              distanceFromLatest === 0
                ? 'text-ink'
                : distanceFromLatest === 1
                  ? 'text-ink-muted'
                  : 'text-ink-faint';

            return (
              <p key={`${index}-${text}`} className={`text-sm leading-6 ${tone}`}>
                {text}
              </p>
            );
          })}

          {partial && (
            <p className="rounded-lg border border-listening/20 bg-listening-soft px-4 py-3 text-sm leading-6 text-listening-dark">
              {partial}
            </p>
          )}

          <p className="min-h-6 pt-1 text-sm text-ink-faint" aria-live="polite">
            {processing && !partial ? 'Sedang memproses ucapan terbaru...' : '\u00a0'}
          </p>
        </div>
      ) : (
        <div className="mt-5 flex min-h-36 items-center justify-center rounded-lg border border-dashed border-line px-6 text-center text-sm leading-6 text-ink-faint">
          {state === 'connecting'
            ? 'Menyiapkan mikrofon...'
            : state === 'listening'
              ? 'Silakan sebutkan pesanan Anda.'
              : 'Hasil ucapan dan riwayat singkat akan tampil di sini.'}
        </div>
      )}
    </div>
  );
}
