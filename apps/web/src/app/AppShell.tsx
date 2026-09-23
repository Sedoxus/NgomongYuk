import { NavLink, Outlet } from 'react-router-dom';
import { useKioskMode } from '../lib/kiosk';

const links = [
  { to: '/order', label: 'Order (OCB)' },
  { to: '/menu', label: 'Menu Board' },
  { to: '/kitchen', label: 'Kitchen' },
  { to: '/mic', label: 'Uji Mikrofon' },
];

export function AppShell() {
  const { kiosk, toggle } = useKioskMode();

  return (
    <div className="flex h-full flex-col">
      {!kiosk && (
        <header className="flex items-center gap-4 border-b border-line bg-surface px-4 py-2 text-sm">
          <span className="font-display text-base font-medium tracking-wide text-brand">
            NgomongYuk
          </span>
          <nav className="flex gap-1">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                className={({ isActive }) =>
                  `rounded-md px-3 py-1 ${isActive ? 'bg-brand text-white' : 'text-ink-muted hover:bg-canvas'}`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <button
            type="button"
            onClick={toggle}
            className="ml-auto rounded-md border border-line px-3 py-1 text-ink-muted hover:bg-canvas"
            title="Toggle kiosk mode (K)"
          >
            Mode kiosk
          </button>
        </header>
      )}
      <main className="min-h-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
