import { useMenu } from '../useMenu';
import { MenuCard } from './MenuCard';

type Props = {
  /** Sisa stok per displayNumber; sementara dari mock sampai ada tabel stok. */
  stockByNumber?: Record<number, number>;
};

export function MenuBoard({ stockByNumber }: Props) {
  const { groups, loading, error } = useMenu();

  if (error) {
    return (
      <p role="alert" className="m-4 rounded-md border border-brand/40 bg-brand/5 p-3 text-brand">
        {error}
      </p>
    );
  }

  return (
    <div className="flex-1 space-y-6 overflow-y-auto p-5">
      {loading && <p className="text-sm text-ink-faint">Memuat menu…</p>}
      {groups.map(({ category, items }) => (
        <section key={category.id}>
          <h2 className="mb-3 border-b border-line pb-2 font-display text-lg font-medium uppercase tracking-wide">
            {category.name}
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {items.map((item) => (
              <MenuCard key={item.id} item={item} stock={stockByNumber?.[item.displayNumber]} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
