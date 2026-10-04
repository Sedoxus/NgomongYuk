import { menuCategories } from '../features/menu/catalog';

/**
 * Menu board — layar yang dilihat pelanggan untuk memilih.
 *
 * Nomor merah pada tiap kartu adalah yang disebut lewat suara ("nomor empat"),
 * jadi harus selalu terbaca dari jarak jauh.
 */
export function MenuPage() {
  return (
    <div className="h-full overflow-y-auto bg-canvas p-4 sm:p-6">
      <div className="mx-auto max-w-5xl space-y-7">
        {menuCategories.map((group) => (
          <section key={group.category}>
            <h2 className="mb-3 border-b border-line pb-2 font-display text-lg font-medium uppercase tracking-wider text-ink-muted">
              {group.category}
            </h2>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {group.items.map((item) => (
                <article
                  key={item.id}
                  className="group relative flex flex-col overflow-hidden rounded-xl border border-line bg-surface transition hover:border-brand/40"
                >
                  <span className="absolute left-2 top-2 z-10 rounded bg-brand px-2 py-0.5 text-xs font-bold text-white shadow-sm">
                    No. {item.id}
                  </span>

                  <div className="flex h-32 items-center justify-center overflow-hidden bg-canvas">
                    {item.img ? (
                      <img
                        src={item.img}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      // Foto belum ada: huruf awal lebih baik daripada kotak kosong.
                      <span aria-hidden="true" className="font-display text-4xl text-ink-faint">
                        {item.name.charAt(0)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
                    <p className="text-sm font-bold leading-snug text-ink">{item.name}</p>
                    {item.stockWarning && (
                      <span className="w-fit rounded border border-amber/40 bg-amber/15 px-2 py-0.5 text-[11px] font-bold text-[#8a6100]">
                        {item.stockWarning}
                      </span>
                    )}
                    <p className="font-display text-base font-medium text-brand">
                      Rp {item.price.toLocaleString('id-ID')}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
