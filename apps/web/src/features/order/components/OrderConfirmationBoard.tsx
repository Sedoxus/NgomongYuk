import { formatRupiah } from '../../../lib/format';

export type OcbLine = {
  id: string;
  displayNumber: number;
  quantity: number;
  name: string;
  note?: string;
  lineTotalRupiah: number;
  /** Item perlu perhatian, mis. stok kurang dari yang diminta. */
  warning?: string;
};

type Props = {
  lines: OcbLine[];
  /** Transkrip terakhir dari ASR; null saat belum ada suara. */
  transcript: string | null;
  /** Balasan AI yang sedang ditampilkan/diucapkan. */
  reply: string | null;
  listening: boolean;
  onConfirm?: () => void;
  onCallStaff?: () => void;
};

/**
 * Order Confirmation Board: layar yang dilihat pelanggan di jalur drive-thru.
 * Display-only seperti OCB asli — satu-satunya tombol adalah konfirmasi dan
 * panggil petugas, karena pelanggan mengubah pesanan lewat suara.
 */
export function OrderConfirmationBoard({
  lines,
  transcript,
  reply,
  listening,
  onConfirm,
  onCallStaff,
}: Props) {
  const total = lines.reduce((sum, l) => sum + l.lineTotalRupiah, 0);

  return (
    <aside className="flex w-96 flex-none flex-col border-l border-line bg-surface">
      <header className="border-b border-line bg-canvas px-4 py-3">
        <p className="flex items-center gap-2 text-sm font-medium text-brand">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full bg-brand ${listening ? 'animate-pulse' : 'opacity-40'}`}
          />
          {listening ? 'Mendengarkan…' : 'Silakan bicara'}
        </p>
        <p className="mt-2 min-h-10 rounded-lg border border-line bg-surface px-3 py-2 font-mono text-xs leading-relaxed text-ink-muted">
          {transcript ?? 'Sebutkan pesanan Anda, misalnya "dua ayam crispy pedas"'}
        </p>
      </header>

      <div className="flex-1 overflow-y-auto p-4">
        <h2 className="mb-3 text-xs font-medium uppercase tracking-widest text-ink-faint">
          Pesanan Anda
        </h2>

        {lines.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line py-8 text-center text-sm text-ink-faint">
            Belum ada pesanan
          </p>
        ) : (
          <ul className="space-y-2">
            {lines.map((line) => (
              <li
                key={line.id}
                className={`flex gap-3 rounded-lg border p-3 ${
                  line.warning ? 'border-amber bg-amber/10' : 'border-line bg-surface'
                }`}
              >
                <span
                  className="inline-flex h-6 min-w-6 flex-none items-center justify-center rounded bg-brand px-1.5 font-display text-sm font-medium text-white"
                  aria-hidden="true"
                >
                  {line.displayNumber}
                </span>
                <div className="flex-1">
                  <p className="text-sm font-medium">
                    {line.quantity} × {line.name}
                  </p>
                  {line.note && <p className="mt-0.5 text-xs text-ink-muted">{line.note}</p>}
                  {line.warning && (
                    <p className="mt-0.5 text-xs font-medium text-[#8a6100]">{line.warning}</p>
                  )}
                </div>
                <span className="text-sm font-medium">{formatRupiah(line.lineTotalRupiah)}</span>
              </li>
            ))}
          </ul>
        )}

        {reply && (
          <p className="mt-4 rounded-lg border border-brand/20 bg-brand/5 p-3 text-xs leading-relaxed text-brand-dark">
            <span className="font-medium">AI: </span>
            {reply}
          </p>
        )}
      </div>

      <footer className="border-t border-line bg-canvas p-4">
        <div className="mb-3 flex items-baseline justify-between">
          <span className="text-sm font-medium text-ink-muted">Total</span>
          <span className="font-display text-2xl font-medium text-brand">
            {formatRupiah(total)}
          </span>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onConfirm}
            disabled={lines.length === 0}
            className="flex-1 rounded-lg bg-brand py-3 text-sm font-medium text-white transition hover:bg-brand-dark disabled:opacity-50"
          >
            Konfirmasi &amp; kirim
          </button>
          <button
            type="button"
            onClick={onCallStaff}
            className="rounded-lg border border-line px-4 text-xs font-medium text-ink-muted transition hover:bg-surface"
          >
            Panggil
            <br />
            petugas
          </button>
        </div>
      </footer>
    </aside>
  );
}
