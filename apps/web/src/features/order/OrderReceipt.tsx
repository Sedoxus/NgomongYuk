import type { AssistantPhase, OrderSummary } from '@ngomongyuk/contracts';
import { formatRupiah } from '../../lib/format';
import { shortOrderNumber } from './orderNumber';

type OrderReceiptProps = {
  order: OrderSummary | null;
  phase: AssistantPhase | null;
  /** Item yang baru masuk di jawaban terakhir — disorot seperti baru tercetak. */
  newItemIds: readonly string[];
};

/** Ringkasan pesanan bergaya struk kertas yang terisi seiring percakapan. */
export function OrderReceipt({ order, phase, newItemIds }: OrderReceiptProps) {
  const items = order?.items ?? [];
  const isTerminal = phase === 'submitted' || phase === 'cancelled';

  return (
    <section
      aria-labelledby="order-summary-title"
      className="receipt order-rise relative mb-2.5 rounded-t-[14px] bg-paper px-5 pt-[22px] pb-5 text-paper-ink shadow-[0_18px_40px_rgb(0_0_0/35%)]"
    >
      <div className="text-center">
        <p className="font-display text-xs tracking-[0.32em] text-paper-muted uppercase">
          NgomongYuk
        </p>
        <h2
          id="order-summary-title"
          className="mt-1.5 font-display text-[22px] font-semibold tracking-[0.06em] uppercase"
        >
          Pesanan Anda
        </h2>
        {order?.orderNumber && (
          <>
            <p aria-hidden="true" className="mt-3 font-display text-6xl leading-none font-semibold">
              {shortOrderNumber(order.orderNumber)}
            </p>
            <p className="mt-1.5 text-xs text-paper-muted">
              Nomor pesanan{' '}
              <span className="font-semibold text-paper-ink">{order.orderNumber}</span>
            </p>
          </>
        )}
      </div>

      <div className="my-3.5 border-t-2 border-dashed border-paper-line" />

      {items.length === 0 ? (
        <div className="flex flex-col gap-2.5 py-1">
          <span aria-hidden="true" className="block h-2.5 w-[78%] rounded-full bg-[#ece5e0]" />
          <span aria-hidden="true" className="block h-2.5 w-[56%] rounded-full bg-[#ece5e0]" />
          <span aria-hidden="true" className="block h-2.5 w-[66%] rounded-full bg-[#ece5e0]" />
          <p className="mt-2 text-center text-sm leading-normal text-paper-muted">
            Belum ada pesanan. Sebutkan pesanan Anda lewat suara.
          </p>
        </div>
      ) : (
        <>
          <ul className="flex flex-col gap-0.5">
            {items.map((item) => {
              const isNew = !isTerminal && newItemIds.includes(item.id);
              return (
                <li
                  key={item.id}
                  data-new={isNew}
                  className="receipt-row grid grid-cols-[34px_minmax(0,1fr)_auto] items-start gap-2.5 rounded-lg px-1.5 py-2"
                >
                  <span className="font-display text-lg leading-snug font-semibold">
                    {item.quantity}×
                  </span>
                  <div className="min-w-0">
                    <p className="text-base leading-snug font-medium">{item.itemNameSnapshot}</p>
                    {item.modifierNotes && (
                      <p className="mt-0.5 text-xs font-semibold tracking-wide text-[#8a5a00] uppercase">
                        {item.modifierNotes}
                      </p>
                    )}
                    {isNew && (
                      <span className="mt-1 inline-block rounded-[5px] bg-brand px-[7px] py-px text-[11px] font-semibold text-white">
                        Baru
                      </span>
                    )}
                  </div>
                  <span className="font-display text-[17px] leading-relaxed font-medium whitespace-nowrap">
                    {formatRupiah(item.lineTotalRupiah)}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="my-3.5 border-t-2 border-dashed border-paper-line" />

          <div className="flex items-baseline justify-between gap-3">
            <span className="font-display text-base font-medium tracking-[0.14em] text-paper-muted uppercase">
              Total
            </span>
            <span className="font-display text-[34px] font-semibold">
              {formatRupiah(order?.totalAmountRupiah ?? 0)}
            </span>
          </div>
        </>
      )}

      {phase === 'submitted' && (
        <span aria-hidden="true" className="receipt-stamp text-[#1f8a4c]">
          DIKIRIM
        </span>
      )}
      {phase === 'cancelled' && (
        <span aria-hidden="true" className="receipt-stamp text-brand-dark">
          DIBATALKAN
        </span>
      )}
    </section>
  );
}
