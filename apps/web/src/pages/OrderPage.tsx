import { useCallback, useState } from 'react';
import { useAsrStream } from '../features/voice/useAsrStream';
import { parseText, type ParseResult } from '../features/nlu/client';
import {
  linesFromSlots,
  mergeLines,
  orderTotal,
  removeLines,
  type OrderLine,
} from '../features/order/orderLines';

type Parsed = { text: string; result: ParseResult | null; error: string | null; ms: number };

export function OrderPage() {
  const [parsed, setParsed] = useState<Parsed[]>([]);
  const [lines, setLines] = useState<OrderLine[]>([]);
  const [rejected, setRejected] = useState<string[]>([]);

  // Setiap ucapan selesai dikirim ke NLU untuk diubah jadi intent + slot,
  // lalu hasilnya diterapkan ke pesanan yang sedang berjalan.
  const handleFinal = useCallback(async (text: string) => {
    const started = performance.now();
    try {
      const result = await parseText(text);
      setRejected(applyToOrder(result, setLines));
      setParsed((prev) =>
        [{ text, result, error: null, ms: Math.round(performance.now() - started) }, ...prev].slice(
          0,
          4,
        ),
      );
    } catch (err) {
      setParsed((prev) =>
        [
          {
            text,
            result: null,
            error: err instanceof Error ? err.message : 'NLU tidak bisa dihubungi',
            ms: 0,
          },
          ...prev,
        ].slice(0, 4),
      );
    }
  }, []);

  const { state, partial, finals, isSpeaking, isProcessing, error, start, stop } = useAsrStream({
    onFinal: (event) => void handleFinal(event.text),
  });
  const isActive = state === 'listening' || state === 'connecting';

  return (
    <div className="flex h-full flex-col items-center gap-5 overflow-y-auto p-4 sm:p-6">
      <OrderBoard
        lines={lines}
        rejected={rejected}
        onClear={() => {
          setLines([]);
          setRejected([]);
        }}
      />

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

      {parsed.length > 0 && <UnderstoodOrder items={parsed} />}
    </div>
  );
}

const SLOT_STYLE: Record<string, string> = {
  menu: 'bg-brand text-white',
  quantity: 'bg-ink text-white',
  variant: 'bg-amber/25 text-[#8a6100]',
  menu_number: 'bg-brand-dark text-white',
  menu_ref: 'bg-canvas text-ink-muted',
};

/** Hasil NLU: apa yang dipahami sistem dari ucapan tadi. */
function UnderstoodOrder({ items }: { items: Parsed[] }) {
  return (
    <section className="w-full max-w-2xl shrink-0 rounded-xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="font-display text-xl font-medium tracking-wide text-brand">
        Yang kami pahami
      </h2>

      <ul className="mt-4 space-y-3">
        {items.map((item, i) => (
          <li key={i} className="rounded-lg border border-line p-3">
            <p className="text-sm text-ink">{item.text}</p>

            {item.error ? (
              <p className="mt-2 text-xs text-brand">{item.error}</p>
            ) : (
              item.result && (
                <>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="rounded bg-ink px-2 py-0.5 font-display text-xs font-medium tracking-wide text-white">
                      {item.result.intent}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {(item.result.confidence * 100).toFixed(0)}%
                    </span>
                    {item.result.needs_review && (
                      <span className="rounded-full bg-amber/25 px-2 py-0.5 text-[11px] font-medium text-[#8a6100]">
                        perlu dicek
                      </span>
                    )}
                    <span className="ml-auto font-mono text-[11px] text-ink-faint">
                      {item.result.engine} · {item.ms} ms
                    </span>
                  </div>

                  {item.result.slots.length > 0 && (
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {item.result.slots.map((slot, j) => (
                        <li
                          key={j}
                          className={`rounded px-2 py-0.5 text-[11px] font-medium ${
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
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Terapkan satu hasil NLU ke pesanan yang sedang berjalan. */
function applyToOrder(
  result: ParseResult,
  setLines: React.Dispatch<React.SetStateAction<OrderLine[]>>,
): string[] {
  switch (result.intent) {
    case 'add_order': {
      const { lines, rejected } = linesFromSlots(result.slots);
      setLines((prev) => mergeLines(prev, lines));
      return rejected;
    }
    case 'remove_item':
      setLines((prev) => removeLines(prev, result.slots));
      return [];
    case 'cancel_order':
      setLines([]);
      return [];
    case 'update_quantity': {
      // Jumlah baru menggantikan, bukan menambah.
      const target = linesFromSlots(result.slots).lines[0];
      if (!target) return [];
      setLines((prev) =>
        prev.map((line) =>
          line.displayNumber === target.displayNumber
            ? { ...line, quantity: target.quantity }
            : line,
        ),
      );
      return [];
    }
    default:
      return []; // greeting, query_menu, dll tidak mengubah pesanan
  }
}

/**
 * Order Confirmation Board: isi pesanan yang sudah masuk lewat suara.
 *
 * Ini bukan daftar menu — menu ada di halaman Menu Board. Yang tampil di sini
 * hanya apa yang benar-benar dipesan pelanggan.
 */
function OrderBoard({
  lines,
  rejected,
  onClear,
}: {
  lines: OrderLine[];
  rejected: string[];
  onClear: () => void;
}) {
  const total = orderTotal(lines);

  return (
    <section className="w-full max-w-2xl shrink-0 rounded-xl border border-line bg-surface p-5 sm:p-6">
      <div className="flex items-baseline gap-3">
        <h2 className="font-display text-xl font-medium tracking-wide text-brand">Pesanan Anda</h2>
        {lines.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="ml-auto text-xs text-ink-muted underline-offset-2 hover:underline"
          >
            Kosongkan
          </button>
        )}
      </div>

      {rejected.length > 0 && (
        <p className="mt-3 rounded-lg border border-amber/40 bg-amber/10 px-3 py-2 text-sm text-[#8a6100]">
          <span className="font-medium">{rejected.join(', ')}</span> tidak ada di menu kami.
        </p>
      )}

      {lines.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line py-10 text-center text-sm text-ink-faint">
          Belum ada pesanan. Sebutkan pesanan Anda lewat suara.
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-line">
            {lines.map((line, i) => (
              <li key={`${line.displayNumber}-${i}`} className="flex items-start gap-3 py-3">
                <span
                  className={`inline-flex h-7 min-w-7 flex-none items-center justify-center rounded px-1.5 font-display text-sm font-medium ${
                    line.displayNumber !== null ? 'bg-brand text-white' : 'bg-canvas text-ink-faint'
                  }`}
                >
                  {line.displayNumber}
                </span>
                <div className="flex-1">
                  <p className="font-medium leading-snug">
                    {line.quantity} × {line.name}
                  </p>
                  {line.notes.length > 0 && (
                    <p className="mt-0.5 text-xs font-medium uppercase text-brand-dark">
                      {line.notes.join(' · ')}
                    </p>
                  )}
                </div>
                <span className="font-medium">
                  Rp {(line.quantity * line.unitPrice).toLocaleString('id-ID')}
                </span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
            <span className="text-sm font-medium text-ink-muted">Total</span>
            <span className="font-display text-2xl font-medium text-brand">
              Rp {total.toLocaleString('id-ID')}
            </span>
          </div>
        </>
      )}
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
    <section className="grid w-full max-w-2xl shrink-0 overflow-hidden rounded-xl border border-line bg-surface md:grid-cols-[220px_1fr]">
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
