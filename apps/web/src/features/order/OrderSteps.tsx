import type { AssistantPhase } from '@ngomongyuk/contracts';

type StepStatus = 'todo' | 'current' | 'done' | 'final' | 'cancelled';

const STEP_CLASS: Record<StepStatus, { item: string; badge: string }> = {
  todo: { item: 'text-night-faint', badge: 'border-[#4a434f] text-night-muted' },
  current: { item: 'text-night-ink', badge: 'border-brand bg-brand text-white' },
  done: { item: 'text-night-muted', badge: 'border-done-line bg-done-deep text-done-glow' },
  final: { item: 'text-night-ink', badge: 'border-done-glow bg-done-glow text-done-deep' },
  cancelled: { item: 'text-night-ink', badge: 'border-night-edge bg-night-edge text-night-ink' },
};

function stepStatuses(phase: AssistantPhase | null): StepStatus[] {
  switch (phase) {
    case 'collecting':
      return ['current', 'todo', 'todo'];
    case 'awaiting_confirmation':
      return ['done', 'current', 'todo'];
    case 'submitted':
      return ['done', 'done', 'final'];
    case 'cancelled':
      return ['todo', 'todo', 'cancelled'];
    default:
      return ['todo', 'todo', 'todo'];
  }
}

/** Tahap pesanan di header: Pesan → Konfirmasi → Dikirim (atau Dibatalkan). */
export function OrderSteps({ phase }: { phase: AssistantPhase | null }) {
  const statuses = stepStatuses(phase);
  const labels = ['Pesan', 'Konfirmasi', phase === 'cancelled' ? 'Dibatalkan' : 'Dikirim'];

  return (
    <nav aria-label="Tahap pesanan">
      <ol className="flex items-center gap-2">
        {labels.map((label, index) => {
          const status = statuses[index];
          const isCurrent = status === 'current';
          const showCheck = status === 'done' || status === 'final';
          return (
            <li
              key={label}
              aria-current={isCurrent ? 'step' : undefined}
              className={`flex items-center gap-[7px] text-[13px] font-medium ${STEP_CLASS[status].item}`}
            >
              <span
                className={`grid size-[26px] flex-none place-items-center rounded-full border-[1.5px] text-xs font-semibold ${STEP_CLASS[status].badge}`}
              >
                {showCheck ? <CheckIcon /> : status === 'cancelled' ? <CrossIcon /> : index + 1}
              </span>
              <span className={isCurrent ? 'inline' : 'hidden lg:inline'}>{label}</span>
              {index < labels.length - 1 && (
                <span
                  aria-hidden="true"
                  className="block h-0.5 w-3 rounded-full bg-night-edge lg:w-[22px]"
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function CheckIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

function CrossIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </svg>
  );
}
