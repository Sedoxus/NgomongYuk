import type { StreamState } from './useAsrStream';

const WAVE_BARS = Array.from({ length: 28 }, (_, index) => index);

type MicDockProps = {
  state: StreamState;
  isSpeaking: boolean;
  isProcessing: boolean;
  isAssistantSpeaking: boolean;
  error: string | null;
  disabled: boolean;
  isTerminal: boolean;
  onToggle: () => void;
};

function statusText({
  state,
  isSpeaking,
  isProcessing,
  error,
}: Pick<MicDockProps, 'state' | 'isSpeaking' | 'isProcessing' | 'error'>): string {
  if (state === 'finalizing') return 'Memproses ucapan terakhir...';
  if (state === 'connecting') return 'Meminta izin mikrofon...';
  if (state === 'error') return error ? 'Mikrofon bermasalah' : 'Koneksi mikrofon terputus';
  if (isProcessing) return 'Memproses ucapan...';
  if (isSpeaking) return 'Suara terdeteksi';
  if (state === 'listening') return 'Mendengarkan pesanan Anda';
  return 'Tekan mikrofon untuk mulai';
}

function hintText({
  state,
  isSpeaking,
  isProcessing,
  isAssistantSpeaking,
  disabled,
  isTerminal,
}: Omit<MicDockProps, 'error' | 'onToggle'>): string {
  if (isTerminal) return 'Mikrofon nonaktif. Mulai pesanan baru untuk memesan lagi.';
  if (state === 'finalizing') return 'Mikrofon sudah mati. Tunggu sebentar sebelum menyalakannya lagi.';
  if (disabled) return 'Menunggu sesi pesanan siap.';
  if (state === 'connecting') return 'Izinkan akses mikrofon di browser.';
  if (state === 'error') return 'Ketuk mikrofon untuk mencoba lagi.';
  if (isAssistantSpeaking && state === 'listening') {
    return 'Bicara kapan saja untuk memotong jawaban.';
  }
  if (isProcessing) return 'Mikrofon tetap aktif.';
  if (isSpeaking) return 'Ucapan Anda sedang ditulis.';
  if (state === 'listening') return 'Ketuk lagi untuk berhenti.';
  return 'Mikrofon mati.';
}

/** Pil mikrofon: tombol, status ucapan, dan gelombang suara dalam satu tempat. */
export function MicDock(props: MicDockProps) {
  const { state, isSpeaking, isProcessing, error, disabled, onToggle } = props;
  const isActive = state === 'connecting' || state === 'listening';

  const micState =
    state === 'error'
      ? 'error'
      : state === 'connecting'
        ? 'connecting'
        : state === 'listening'
          ? isSpeaking
            ? 'voice'
            : 'listening'
          : 'off';
  const waveState = isActive && isSpeaking ? 'live' : state === 'listening' ? 'quiet' : 'off';
  const borderClass =
    state === 'error'
      ? 'border-alert-line'
      : isActive && isSpeaking
        ? 'border-voice shadow-[0_0_0_4px_rgb(108_192_255/14%),0_18px_40px_rgb(0_0_0/45%)]'
        : isActive && isProcessing
          ? 'border-confirm-line'
          : isActive
            ? 'border-[#2c5a82]'
            : 'border-[#342f37]';

  return (
    <div
      className={`relative flex w-full max-w-[640px] items-center gap-3 rounded-full border bg-night-chip py-2 pr-[18px] pl-2 shadow-[0_18px_40px_rgb(0_0_0/45%)] transition-[border-color,box-shadow] duration-300 lg:max-w-[700px] lg:gap-[18px] lg:py-2.5 lg:pr-[30px] lg:pl-2.5 ${borderClass}`}
    >
      <button
        type="button"
        onClick={onToggle}
        disabled={disabled}
        className="mic-button size-[60px] lg:size-[76px]"
        data-state={micState}
        aria-label={isActive ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
        aria-pressed={isActive}
        title={isActive ? 'Berhenti mendengarkan' : 'Mulai mendengarkan'}
      >
        <svg
          className="size-[26px] lg:size-8"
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
      </button>

      <div className="min-w-0 flex-1">
        <p
          aria-live="polite"
          className="font-display text-base leading-tight font-medium tracking-wide lg:text-[22px]"
        >
          {statusText({ state, isSpeaking, isProcessing, error })}
        </p>
        {state === 'error' && error ? (
          <p role="alert" className="mt-0.5 text-[12.5px] leading-snug text-alert lg:text-sm">
            {error}
          </p>
        ) : (
          <p className="mt-0.5 text-[12.5px] leading-snug text-night-muted lg:text-sm">
            {hintText(props)}
          </p>
        )}
      </div>

      <div className="voice-wave" data-state={waveState} aria-hidden="true">
        {WAVE_BARS.map((bar) => (
          <i key={bar} />
        ))}
      </div>
    </div>
  );
}
