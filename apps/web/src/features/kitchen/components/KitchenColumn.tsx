import type { KitchenOrder, KitchenStatus } from '@ngomongyuk/contracts';
import { OrderCard } from './OrderCard';

type Props = {
  status: KitchenStatus;
  orders: KitchenOrder[];
  pending: ReadonlySet<string>;
  onAdvance: (orderId: string) => void;
};

const META: Record<KitchenStatus, { title: string; accent: string; count: string }> = {
  submitted: { title: 'BARU', accent: 'border-t-brand', count: 'text-brand' },
  preparing: { title: 'DIPROSES', accent: 'border-t-amber', count: 'text-[#b45309]' },
  ready: { title: 'SIAP', accent: 'border-t-success', count: 'text-success' },
};

export function KitchenColumn({ status, orders, pending, onAdvance }: Props) {
  const meta = META[status];
  return (
    <section
      className={`flex min-h-0 flex-col rounded-lg border border-line border-t-[5px] bg-surface p-3 ${meta.accent}`}
      aria-label={`Kolom ${meta.title}`}
    >
      <header className="mb-2 flex items-baseline justify-between">
        <h2 className="font-display text-base font-medium tracking-wide">{meta.title}</h2>
        <span className={`font-display text-base font-medium ${meta.count}`}>{orders.length}</span>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        {orders.length === 0 ? (
          <p className="rounded-md border border-dashed border-line py-6 text-center text-sm text-ink-faint">
            Kosong
          </p>
        ) : (
          orders.map((o) => (
            <OrderCard key={o.id} order={o} pending={pending.has(o.id)} onAdvance={onAdvance} />
          ))
        )}
      </div>
    </section>
  );
}
