import { MenuGrid } from '../features/menu/MenuGrid';
import { useMenu } from '../features/menu/useMenu';

export function MenuPage() {
  const { menu, isLoading, error, retry } = useMenu();

  return (
    <div className="h-full overflow-y-auto bg-canvas px-4 py-6 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand">NgomongYuk</p>
          <h1 className="font-display text-3xl font-medium uppercase tracking-wide text-ink">
            Menu
          </h1>
          <p className="text-sm text-ink-muted">
            Sebutkan nama atau nomor menu saat memesan lewat suara.
          </p>
        </header>

        {isLoading ? (
          <p role="status" className="rounded-xl border border-line bg-surface p-6 text-ink-muted">
            Memuat menu...
          </p>
        ) : error ? (
          <div role="alert" className="rounded-xl border border-line bg-surface p-6">
            <p className="text-ink">{error}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-4 rounded-md bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark"
            >
              Coba lagi
            </button>
          </div>
        ) : menu && menu.items.length > 0 ? (
          <MenuGrid categories={menu.categories} items={menu.items} />
        ) : (
          <p className="rounded-xl border border-line bg-surface p-6 text-ink-muted">
            Menu belum tersedia.
          </p>
        )}
      </div>
    </div>
  );
}
