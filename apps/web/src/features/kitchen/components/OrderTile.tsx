import { useEffect, useState } from 'react';
import type { KitchenOrder } from '@ngomongyuk/contracts';
import { ElapsedTimer } from './ElapsedTimer';

type Props = {
  order: KitchenOrder;
  /** Posisi 1–8, sama dengan tombol bump bar. */
  slot: number;
  onBump: (orderId: string) => void;
};

/** Ambang warna header tile (detik). */
const WARN_AFTER = 90;
const LATE_AFTER = 240;

const HEADER = {
  fresh: 'bg-[#DCFCE7] text-[#14532D]',
  warn: 'bg-[#FEF3C7] text-[#78350F]',
  late: 'bg-brand text-white',
};

function ageOf(order: KitchenOrder): number {
  return (Date.now() - new Date(order.confirmedAt ?? order.createdAt).getTime()) / 1000;
}

export function OrderTile({ order, slot, onBump }: Props) {
  const [age, setAge] = useState(() => ageOf(order));

  useEffect(() => {
    const id = setInterval(() => setAge(ageOf(order)), 1000);
    return () => clearInterval(id);
  }, [order]);

  const tone = age >= LATE_AFTER ? 'late' : age >= WARN_AFTER ? 'warn' : 'fresh';

  return (
    <button
      type="button"
      onClick={() => onBump(order.id)}
      aria-label={`Selesaikan order ${order.orderNumber ?? ''} (tombol ${slot})`}
      className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-line bg-surface text-left transition hover:border-ink focus-visible:outline-2 focus-visible:outline-ink active:scale-[0.99]"
    >
      <header
        className={`flex items-center justify-between px-3 py-2 font-display text-lg font-medium ${HEADER[tone]}`}
      >
        <span>{order.orderNumber ?? '—'}</span>
        <ElapsedTimer since={order.confirmedAt ?? order.createdAt} className="text-base" />
      </header>

      <ul className="flex-1 space-y-1.5 px-3 py-2.5 text-[17px] leading-snug">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start gap-2">
            <span
              className="mt-1 inline-flex h-4 w-4 flex-none items-center justify-center bg-brand text-[10px] font-medium text-white"
              aria-hidden="true"
            >
              {item.displayNumber ?? '·'}
            </span>
            <span>
              <span className="font-medium">{item.quantity}×</span> {item.itemNameSnapshot}
              {item.modifierNotes && (
                <span className="ml-1.5 font-medium uppercase text-brand-dark">
                  {item.modifierNotes}
                </span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </button>
  );
}
