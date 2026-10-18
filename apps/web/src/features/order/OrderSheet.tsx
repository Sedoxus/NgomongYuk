import type { ReactNode } from 'react';

export type OrderSheetPeek = {
  tone: 'neutral' | 'confirm' | 'done';
  icon: 'bag' | 'mic' | 'check';
  title: string;
  subtitle: string;
};

type OrderSheetProps = {
  /** Di desktop sheet selalu tampil sebagai kolom kanan. */
  isDesktop: boolean;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  peek: OrderSheetPeek;
  children: ReactNode;
};

const PEEK_TONE: Record<OrderSheetPeek['tone'], { bar: string; icon: string }> = {
  neutral: { bar: '', icon: 'bg-[#2b2530] text-night-ink' },
  confirm: { bar: 'bg-confirm-deep', icon: 'bg-amber text-confirm-deep' },
  done: { bar: 'bg-done-deep', icon: 'bg-done-glow text-done-deep' },
};

/**
 * Struk pesanan: kolom kanan di desktop, bottom sheet di HP.
 * Saat tertutup di HP hanya ringkasan (peek) yang terlihat di atas pil mikrofon.
 */
export function OrderSheet({
  isDesktop,
  isOpen,
  onToggle,
  onClose,
  peek,
  children,
}: OrderSheetProps) {
  const isCollapsed = !isDesktop && !isOpen;

  return (
    <>
      {!isDesktop && isOpen && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Tutup ringkasan pesanan"
          onClick={onClose}
          className="order-scrim absolute inset-0 z-20 bg-[rgb(8_6_10/62%)]"
        />
      )}
      <aside
        aria-label="Ringkasan pesanan"
        className={`absolute inset-x-0 bottom-0 z-30 flex max-h-[calc(100%-48px)] flex-col rounded-t-3xl border border-b-0 border-night-line bg-night-raised shadow-[0_-24px_60px_rgb(0_0_0/55%)] transition-transform duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] lg:static lg:col-start-2 lg:row-span-2 lg:row-start-2 lg:max-h-none lg:translate-y-0 lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l lg:border-[#221e25] lg:bg-[#141116] lg:shadow-none lg:transition-none ${
          isOpen ? 'translate-y-0' : 'translate-y-[calc(100%-64px)]'
        }`}
      >
        {!isDesktop && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={isOpen}
            aria-controls="order-sheet-body"
            className={`flex h-16 w-full flex-none flex-col gap-2 rounded-t-3xl px-[18px] pt-2 pb-2.5 text-left transition-colors ${PEEK_TONE[peek.tone].bar}`}
          >
            <span
              aria-hidden="true"
              className="block h-1 w-10 self-center rounded-full bg-[#4a434f]"
            />
            <span className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className={`grid size-8 flex-none place-items-center rounded-[10px] ${PEEK_TONE[peek.tone].icon}`}
              >
                <PeekIcon icon={peek.icon} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="text-[15px] leading-tight font-semibold">{peek.title}</span>
                <span className="text-[12.5px] leading-snug text-night-muted">{peek.subtitle}</span>
              </span>
              <svg
                className={`ml-auto flex-none transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`}
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M6 15l6-6 6 6" />
              </svg>
            </span>
          </button>
        )}
        <div
          id="order-sheet-body"
          inert={isCollapsed}
          className="flex min-h-0 flex-1 flex-col gap-[18px] overflow-y-auto px-4 pt-1.5 pb-[22px] lg:gap-5 lg:p-7"
        >
          {children}
        </div>
      </aside>
    </>
  );
}

function PeekIcon({ icon }: { icon: OrderSheetPeek['icon'] }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={icon === 'check' ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icon === 'bag' && (
        <>
          <path d="M6 7h12l-1 13H7L6 7z" />
          <path d="M9 7a3 3 0 0 1 6 0" />
        </>
      )}
      {icon === 'mic' && (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0" />
          <path d="M12 18v3" />
        </>
      )}
      {icon === 'check' && <path d="M5 12l5 5L20 7" />}
    </svg>
  );
}
