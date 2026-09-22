import type { MenuItem } from '@ngomongyuk/contracts';
import { formatRupiah } from '../../../lib/format';

type Props = {
  item: MenuItem;
  /** Sisa stok; undefined = tidak dilacak. */
  stock?: number;
};

/** Ambang munculnya peringatan "sisa n" di kartu menu. */
const LOW_STOCK = 3;

export function MenuCard({ item, stock }: Props) {
  const soldOut = !item.isAvailable || stock === 0;
  const low = !soldOut && stock !== undefined && stock <= LOW_STOCK;

  return (
    <article
      className={`relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface ${
        soldOut ? 'opacity-60' : ''
      }`}
    >
      <span
        className="absolute left-2 top-2 z-10 inline-flex h-6 min-w-6 items-center justify-center rounded bg-brand px-1.5 font-display text-sm font-medium text-white"
        aria-label={`Nomor menu ${item.displayNumber}`}
      >
        {item.displayNumber}
      </span>

      <div className="flex h-28 items-center justify-center bg-photo">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <span aria-hidden="true" className="font-display text-3xl text-ink-faint">
            {item.name.charAt(0)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 p-3">
        <p className="font-medium leading-snug">{item.name}</p>
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span className="font-display text-lg font-medium text-brand">
            {formatRupiah(item.priceRupiah)}
          </span>
          {soldOut ? (
            <span className="rounded bg-canvas px-2 py-0.5 text-[11px] font-medium text-ink-muted">
              Habis
            </span>
          ) : (
            low && (
              <span className="rounded bg-amber/25 px-2 py-0.5 text-[11px] font-medium text-[#8a6100]">
                Sisa {stock}
              </span>
            )
          )}
        </div>
      </div>
    </article>
  );
}
