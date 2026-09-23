import { useCallback, useState } from 'react';
import type { AsrFinal } from '../features/asr/client';
import { useAsr } from '../features/asr/useAsr';
import { parseText, type ParseResult } from '../features/nlu/client';

/**
 * Halaman uji ujung-ke-ujung: suara → ASR → NLU.
 *
 * Bukan layar pelanggan. Gunanya memastikan kedua service tersambung dan
 * membaca angka latensinya tanpa perlu merakit OCB lebih dulu.
 */

type Turn = {
  asr: AsrFinal;
  nlu: ParseResult | null;
  nluError: string | null;
  nluMs: number | null;
};

const SLOT_STYLE: Record<string, string> = {
  menu: 'bg-brand text-white',
  quantity: 'bg-ink text-white',
  variant: 'bg-amber/30 text-[#8a6100]',
  menu_number: 'bg-brand-dark text-white',
  menu_ref: 'bg-canvas text-ink-muted',
};

export function MicPage() {
  const [turns, setTurns] = useState<Turn[]>([]);

  const handleFinal = useCallback(async (asr: AsrFinal) => {
    // Teks kosong berarti hanya derau — jangan bebani NLU.
    if (!asr.text.trim()) return;

    const started = performance.now();
    try {
      const nlu = await parseText(asr.text);
      setTurns((prev) =>
        [
          { asr, nlu, nluError: null, nluMs: Math.round(performance.now() - started) },
          ...prev,
        ].slice(0, 8),
      );
    } catch (err) {
      setTurns((prev) =>
        [
          {
            asr,
            nlu: null,
            nluError: err instanceof Error ? err.message : 'NLU tidak bisa dihubungi',
            nluMs: null,
          },
          ...prev,
        ].slice(0, 8),
      );
    }
  }, []);

  const { state, committed, pending, level, error, start, stop, end } = useAsr({
    onFinal: handleFinal,
  });
  const listening = state === 'listening';

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-4 p-6">
      <header className="flex items-center gap-3">
        <h1 className="font-display text-xl font-medium tracking-wide">UJI SUARA → PESANAN</h1>
        <span className="text-sm text-ink-muted">{state}</span>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={listening ? stop : start}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              listening
                ? 'border border-ink text-ink hover:bg-canvas'
                : 'bg-brand text-white hover:bg-brand-dark'
            }`}
          >
            {listening ? 'Berhenti' : 'Mulai bicara'}
          </button>
          <button
            type="button"
            onClick={end}
            disabled={!listening}
            className="rounded-lg border border-line px-4 py-2 text-sm text-ink-muted transition hover:bg-canvas disabled:opacity-40"
          >
            Selesai
          </button>
        </div>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-brand/40 bg-brand/5 px-3 py-2 text-sm text-brand"
        >
          {error}
        </p>
      )}

      <div className="h-2 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
        <div
          className="h-full bg-brand transition-[width] duration-75"
          style={{ width: `${Math.min(100, level * 300)}%` }}
        />
      </div>

      <section className="min-h-24 rounded-xl border border-line bg-surface p-4 text-lg leading-relaxed">
        {committed || pending ? (
          <p>
            <span>{committed}</span> <span className="text-ink-faint">{pending}</span>
          </p>
        ) : (
          <p className="text-ink-faint">
            Tekan &ldquo;Mulai bicara&rdquo;, lalu sebutkan pesanan — misalnya &ldquo;dua ayam
            crispy pedas sama satu es teh manis tanpa es&rdquo;.
          </p>
        )}
      </section>

      {turns.length > 0 && (
        <section className="flex-1 space-y-3 overflow-y-auto">
          {turns.map((turn, i) => (
            <article key={i} className="rounded-xl border border-line bg-surface p-4">
              <p className="text-base">{turn.asr.text}</p>

              {turn.nluError ? (
                <p className="mt-2 text-sm text-brand">{turn.nluError}</p>
              ) : (
                turn.nlu && (
                  <>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="rounded-lg bg-ink px-2.5 py-1 font-display text-sm font-medium tracking-wide text-white">
                        {turn.nlu.intent}
                      </span>
                      <span className="text-xs text-ink-muted">
                        {(turn.nlu.confidence * 100).toFixed(1)}%
                      </span>
                      {turn.nlu.needs_review && (
                        <span className="rounded-full bg-amber/25 px-2 py-0.5 text-xs font-medium text-[#8a6100]">
                          perlu dicek
                        </span>
                      )}
                      <span className="ml-auto text-[11px] text-ink-faint">
                        engine: {turn.nlu.engine}
                      </span>
                    </div>

                    {turn.nlu.slots.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {turn.nlu.slots.map((slot, j) => (
                          <li
                            key={j}
                            className={`rounded px-2 py-1 text-xs font-medium ${
                              SLOT_STYLE[slot.type] ?? 'bg-canvas text-ink'
                            }`}
                          >
                            {slot.type}: {String(slot.value)}
                            {slot.display_number !== null && ` #${slot.display_number}`}
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )
              )}

              <p className="mt-2 font-mono text-xs text-ink-muted">
                ASR jeda {turn.asr.tail_latency_ms} ms · audio {Math.round(turn.asr.audio_ms)} ms
                {turn.nluMs !== null && ` · NLU ${turn.nluMs} ms`}
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
