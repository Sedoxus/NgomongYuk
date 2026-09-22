import { useEffect, useState } from 'react';
import type { MenuCategory, MenuItem } from '@ngomongyuk/contracts';
import { menuRepository } from './index';

export type MenuGroup = { category: MenuCategory; items: MenuItem[] };

type State = {
  groups: MenuGroup[];
  loading: boolean;
  error: string | null;
};

/** Muat katalog menu dan kelompokkan per kategori, urut sesuai sortOrder. */
export function useMenu(): State {
  const [state, setState] = useState<State>({ groups: [], loading: true, error: null });

  useEffect(() => {
    let cancelled = false;
    menuRepository
      .list()
      .then(({ categories, items }) => {
        if (cancelled) return;
        const groups = categories
          .filter((c) => c.isActive)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((category) => ({
            category,
            items: items
              .filter((i) => i.categoryId === category.id)
              .sort((a, b) => a.displayNumber - b.displayNumber),
          }))
          .filter((g) => g.items.length > 0);
        setState({ groups, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          groups: [],
          loading: false,
          error: err instanceof Error ? err.message : 'Gagal memuat menu',
        });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return state;
}
