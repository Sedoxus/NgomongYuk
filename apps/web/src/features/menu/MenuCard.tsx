import type { MenuItem } from '@ngomongyuk/contracts';
import { formatRupiah } from '../../lib/format';

export function MenuCard({ item }: { item: MenuItem }) {
  return (
    <article
      className={`group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface ${item.isAvailable ? 'transition hover:border-brand/40' : 'opacity-60 grayscale'}`}
    >
      <span className="absolute left-2 top-2 z-10 rounded bg-brand px-2 py-0.5 text-xs font-bold text-white shadow-sm">
        No. {item.displayNumber}
      </span>

      <div className="flex h-36 items-center justify-center overflow-hidden bg-photo">
        {item.imageUrl ? (
          <img src={item.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
        ) : (
          <span aria-hidden="true" className="font-display text-5xl text-ink-faint">
            {item.name.charAt(0)}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-3">
        <div className="flex flex-wrap gap-1">
          {item.isSpecial && (
            <span className="rounded bg-amber/20 px-2 py-0.5 text-xs font-semibold text-ink">
              Spesial
            </span>
          )}
          {!item.isAvailable && (
            <span className="rounded bg-canvas px-2 py-0.5 text-xs font-semibold text-ink">
              Tidak tersedia
            </span>
          )}
        </div>

        <h3 className="text-sm font-bold leading-snug text-ink">{item.name}</h3>
        {item.description && (
          <p className="text-xs leading-relaxed text-ink-muted">{item.description}</p>
        )}
        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.tags.map((tag) => (
              <span
                key={tag}
                className="rounded border border-line px-2 py-0.5 text-[11px] text-ink-muted"
              >
                {tag}
              </span>
            ))}
          </div>
        )}
        <p className="mt-auto pt-1 font-display text-lg font-medium text-brand">
          {formatRupiah(item.priceRupiah)}
        </p>
      </div>
    </article>
  );
}
