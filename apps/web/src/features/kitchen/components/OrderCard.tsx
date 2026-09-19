import type { KitchenOrder, KitchenStatus } from '@ngomongyuk/contracts';
import { formatRupiah } from '../../../lib/format';
import { ElapsedTimer } from './ElapsedTimer';

type Props = {
  order: KitchenOrder;
  pending: boolean;
  onAdvance: (orderId: string) => void;
};

const ACTION_LABEL: Record<KitchenStatus, string> = {
  submitted: 'Mulai proses →',
  preparing: 'Tandai siap →',
  ready: 'Diserahkan',
};

export function OrderCard({ order, pending, onAdvance }: Props) {
  const status = order.status as KitchenStatus;
  const isReady = status === 'ready';

  return (
    <article
      className={`rounded-lg border border-line bg-surface p-3 shadow-sm transition ${isReady ? 'opacity-85' : ''}`}
      aria-label={`Order ${order.orderNumber ?? order.id}`}
    >
      <header className="mb-2 flex items-center justify-between">
        <span className="font-display text-xl font-medium">{order.orderNumber ?? '—'}</span>
        <span className="flex items-center gap-1.5">
          {isReady && (
            <span className="text-success" aria-hidden="true">
              ✓
            </span>
          )}
          <ElapsedTimer
            since={order.confirmedAt ?? order.createdAt}
            warnAfter={status === 'submitted' ? 300 : 600}
          />
        </span>
      </header>

      <ul className="space-y-1 text-[15px] leading-snug">
        {order.items.map((item) => (
          <li key={item.id} className="flex items-start gap-2">
            <span
              className="mt-0.5 inline-flex h-4 w-4 flex-none items-center justify-center bg-brand text-[10px] font-medium text-white"
              aria-label={item.displayNumber ? `Nomor menu ${item.displayNumber}` : undefined}
            >
              {item.displayNumber ?? '·'}
            </span>
            <span>
              <span className="font-medium">{item.quantity} ×</span> {item.itemNameSnapshot}
              {item.modifierNotes && (
                <span className="text-ink-muted"> — {item.modifierNotes}</span>
              )}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full bg-canvas px-2 py-0.5 text-ink-muted">
          {order.handledBy === 'staff' ? 'oleh petugas' : 'oleh AI'}
        </span>
        {order.needsReview && (
          <span className="rounded-full bg-amber/25 px-2 py-0.5 font-medium text-[#8a6100]">
            Perlu dicek
          </span>
        )}
        <span className="ml-auto text-ink-muted">{formatRupiah(order.totalAmountRupiah)}</span>
      </div>

      <button
        type="button"
        disabled={pending}
        onClick={() => onAdvance(order.id)}
        className={`mt-3 w-full rounded-md px-3 py-2 text-sm font-medium transition disabled:opacity-50 ${
          status === 'submitted'
            ? 'bg-brand text-white hover:bg-brand-dark'
            : status === 'preparing'
              ? 'border border-ink text-ink hover:bg-canvas'
              : 'border border-line text-ink-muted hover:bg-canvas'
        }`}
      >
        {pending ? 'Menyimpan…' : ACTION_LABEL[status]}
      </button>
    </article>
  );
}
