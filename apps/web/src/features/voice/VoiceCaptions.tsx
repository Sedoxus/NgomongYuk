import type { StreamState } from './useAsrStream';

type VoiceCaptionsProps = {
  state: StreamState;
  partial: string;
  finals: string[];
  latencyMs?: number | null;
  isProcessing: boolean;
};

function formatLatency(latencyMs: number | null | undefined): string | null {
  if (latencyMs == null || !Number.isFinite(latencyMs) || latencyMs < 0) {
    return null;
  }
  return `${Math.round(latencyMs)} ms`;
}

function emptyText(state: StreamState): string {
  if (state === 'finalizing') return 'Memproses ucapan terakhir...';
  if (state === 'connecting') return 'Menyiapkan mikrofon...';
  if (state === 'listening') return 'Silakan sebutkan pesanan Anda.';
  return 'Hasil ucapan akan tampil di sini.';
}

/**
 * Subtitle ucapan pelanggan: ucapan terbaru besar di bawah, ucapan
 * sebelumnya mengecil dan memudar ke atas.
 */
export function VoiceCaptions({
  state,
  partial,
  finals,
  latencyMs = null,
  isProcessing,
}: VoiceCaptionsProps) {
  const latestFinal = partial ? null : (finals[finals.length - 1] ?? null);
  const history = partial ? finals.slice(-2) : finals.slice(-3, -1);
  const isEmpty = !partial && latestFinal === null;
  const formattedLatency = formatLatency(latencyMs);

  return (
    <div
      aria-live="polite"
      aria-label="Ucapan Anda"
      className="caption-stack relative z-10 flex min-h-0 w-full max-w-[760px] flex-1 flex-col items-center justify-end gap-1.5 overflow-hidden px-1 pt-2.5 pb-3 text-center lg:h-[clamp(120px,22vh,210px)] lg:flex-none"
    >
      {isEmpty && <p className="text-[15px] leading-normal text-night-faint">{emptyText(state)}</p>}

      {history.map((text, index) => (
        <p key={`${index}-${text}`} className="text-sm leading-snug text-[#857b80] lg:text-[17px]">
          <span className="sr-only">Ucapan selesai</span>
          {text}
        </p>
      ))}

      {latestFinal !== null && (
        <div>
          <span className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-night-faint uppercase">
            <span>Ucapan selesai</span>
            {formattedLatency && (
              <span className="font-mono tracking-normal text-night-muted normal-case">
                · {formattedLatency}
              </span>
            )}
          </span>
          <p className="text-xl leading-snug font-medium text-[#d8cfc9] lg:text-3xl">
            {latestFinal}
          </p>
        </div>
      )}

      {partial && (
        <div>
          <span className="mb-1.5 inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.12em] text-voice-soft uppercase">
            <span className="status-dot" data-tone="blue" data-pulse="true" aria-hidden="true" />
            <span>Ucapan sementara</span>
            {formattedLatency && (
              <span className="font-mono tracking-normal text-voice-soft/80 normal-case">
                · {formattedLatency}
              </span>
            )}
          </span>
          <p className="sr-only">{partial}</p>
          {/* Kata dipecah supaya kata baru muncul satu per satu; teks utuhnya di atas untuk pembaca layar. */}
          <div
            aria-hidden="true"
            className="flex flex-wrap justify-center gap-x-[0.28em] text-xl leading-snug font-medium text-night-ink lg:text-3xl"
          >
            {partial
              .trim()
              .split(/\s+/)
              .map((word, index) => (
                <span key={index} className="caption-word">
                  {word}
                </span>
              ))}
            <span className="caption-caret" />
          </div>
        </div>
      )}

      {isProcessing && (
        <p className="mt-1.5 inline-flex items-center gap-2 text-[13px] text-confirm">
          <span className="thinking-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          Sedang memproses ucapan terbaru
        </p>
      )}
    </div>
  );
}
