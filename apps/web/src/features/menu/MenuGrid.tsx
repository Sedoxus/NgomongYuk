import type { MenuCategory, MenuItem } from '@ngomongyuk/contracts';
import { MenuCard } from './MenuCard';

type MenuGridProps = {
  categories: MenuCategory[];
  items: MenuItem[];
};

export function MenuGrid({ categories, items }: MenuGridProps) {
  return (
    <div className="space-y-8">
      {categories.map((category) => {
        const categoryItems = items.filter((item) => item.categoryId === category.id);
        if (categoryItems.length === 0) return null;

        return (
          <section key={category.id} aria-labelledby={`menu-category-${category.id}`}>
            <h2
              id={`menu-category-${category.id}`}
              className="mb-3 border-b border-line pb-2 font-display text-lg font-medium uppercase tracking-wider text-ink-muted"
            >
              {category.name}
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {categoryItems.map((item) => (
                <MenuCard key={item.id} item={item} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
