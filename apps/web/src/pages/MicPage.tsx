import { useAsr } from '../features/asr/useAsr';
import type { AsrFinal } from '../features/asr/client';
import { useState } from 'react';

/**
 * Halaman uji mikrofon — bukan layar pelanggan.
 *
 * Dipakai untuk memastikan jalur mikrofon → PCM16 → WebSocket → ASR bekerja,
 * dan untuk membaca angka latensi tanpa perlu merakit OCB lebih dulu.
 */
export function MicPage() {
  const [history, setHistory] = useState<AsrFinal[]>([]);
  const { state, committed, pending, level, error, start, stop, end } = useAsr({
    onFinal: (result) => setHistory((prev) => [result, ...prev].slice(0, 10)),
  });

  const listening = state === 'listening';

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col gap-4 p-6">
      <header className="flex items-center gap-3">
        <h1 className="font-display text-xl font-medium tracking-wide">UJI MIKROFON</h1>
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

      {/* Indikator tingkat suara: memastikan mikrofon benar-benar menangkap. */}
      <div className="h-2 overflow-hidden rounded-full bg-canvas" aria-hidden="true">
        <div
          className="h-full bg-brand transition-[width] duration-75"
          style={{ width: `${Math.min(100, level * 300)}%` }}
        />
      </div>

      <section className="min-h-28 rounded-xl border border-line bg-surface p-4 text-lg leading-relaxed">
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

      <p className="text-xs text-ink-faint">Teks hitam sudah final, abu-abu masih bisa berubah.</p>

      {history.length > 0 && (
        <section className="flex-1 overflow-y-auto">
          <h2 className="mb-2 text-xs font-medium uppercase tracking-widest text-ink-faint">
            Hasil final
          </h2>
          <ul className="space-y-2">
            {history.map((result, i) => (
              <li key={i} className="rounded-lg border border-line bg-surface p-3">
                <p className="text-sm">
                  {result.text || <em className="text-ink-faint">kosong</em>}
                </p>
                <p className="mt-1 font-mono text-xs text-ink-muted">
                  jeda {result.tail_latency_ms} ms · audio {Math.round(result.audio_ms)} ms ·{' '}
                  {result.decode_count}× decode, rata-rata {result.avg_decode_ms} ms
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
