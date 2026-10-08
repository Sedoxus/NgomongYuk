import type { AssistantPhase, OrderSummary } from '@ngomongyuk/contracts';
import { formatRupiah } from '../../lib/format';

type OrderSummaryCardProps = {
  order: OrderSummary | null;
  phase: AssistantPhase | null;
  isStartingNewOrder: boolean;
  onStartNewOrder: () => void;
};

export function OrderSummaryCard({
  order,
  phase,
  isStartingNewOrder,
  onStartNewOrder,
}: OrderSummaryCardProps) {
  const canStartNewOrder = phase === 'submitted' || phase === 'cancelled';

  return (
    <section
      aria-labelledby="order-summary-title"
      className="rounded-xl border border-line bg-surface p-5 sm:p-6"
    >
      <div className="flex items-baseline gap-3">
        <h2
          id="order-summary-title"
          className="font-display text-xl font-medium tracking-wide text-brand"
        >
          Pesanan Anda
        </h2>
        {order?.orderNumber && (
          <p className="ml-auto text-right text-xs text-ink-muted">
            Nomor pesanan <span className="font-semibold text-ink">{order.orderNumber}</span>
          </p>
        )}
      </div>

      {!order || order.items.length === 0 ? (
        <p className="mt-4 rounded-lg border border-dashed border-line py-10 text-center text-sm text-ink-faint">
          Belum ada pesanan. Sebutkan pesanan Anda lewat suara.
        </p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-line">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium leading-snug">
                    {item.quantity} × {item.itemNameSnapshot}
                  </p>
                  {item.modifierNotes && (
                    <p className="mt-0.5 text-xs font-medium uppercase text-brand-dark">
                      {item.modifierNotes}
                    </p>
                  )}
                </div>
                <span className="shrink-0 font-medium">{formatRupiah(item.lineTotalRupiah)}</span>
              </li>
            ))}
          </ul>

          <div className="mt-4 flex items-baseline justify-between border-t border-line pt-4">
            <span className="text-sm font-medium text-ink-muted">Total</span>
            <span className="font-display text-2xl font-medium text-brand">
              {formatRupiah(order.totalAmountRupiah)}
            </span>
          </div>
        </>
      )}

      {canStartNewOrder && (
        <button
          type="button"
          onClick={onStartNewOrder}
          disabled={isStartingNewOrder}
          className="mt-5 w-full rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white transition hover:bg-brand-dark disabled:cursor-wait disabled:opacity-60"
        >
          {isStartingNewOrder ? 'Menyiapkan pesanan baru...' : 'Mulai Pesanan Baru'}
        </button>
      )}
    </section>
  );
}
