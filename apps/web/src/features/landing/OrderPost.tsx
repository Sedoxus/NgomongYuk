import { BotAvatar } from '../assistant/BotAvatar';
import { describeBotMode, type BotMode } from '../assistant/botMode';
import { formatRupiah } from '../../lib/format';
import { useMediaQuery } from '../../lib/useMediaQuery';
import {
  ORDER_POST_FINAL,
  ORDER_POST_SCRIPT,
  useOrderPostDemo,
  wordsOf,
  type OrderPostDemoState,
} from './useOrderPostDemo';

const GREETING = 'Halo! Mau pesan apa?';

type OrderPostProps = {
  isPaused: boolean;
  onTogglePause: () => void;
};

/** Apa yang tampil di layar tiang pesan untuk satu keadaan demo. */
function describeScreen(state: OrderPostDemoState) {
  const line = state.step >= 0 ? ORDER_POST_SCRIPT[state.step] : null;
  const previous = state.step > 0 ? ORDER_POST_SCRIPT[state.step - 1] : null;
  const isListening = state.phase === 'listen';
  const isReplying = state.phase === 'reply' && line !== null;
  const isSubmitted = isReplying && Boolean(line?.submitted);

  let mode: BotMode = 'hello';
  if (isListening) mode = 'listening';
  else if (state.phase === 'think') mode = 'thinking';
  else if (isReplying) mode = isSubmitted ? 'happy' : 'speaking';

  let words: string[] = [];
  if (line && isListening) words = wordsOf(state.step).slice(0, state.words);
  else if (line && state.phase !== 'hello') words = wordsOf(state.step);

  return {
    mode,
    isListening,
    isSubmitted,
    isCustomerSpeaking: isListening && state.words > 0,
    reply: isReplying ? line.reply : (previous?.reply ?? GREETING),
    isReplyDimmed: isListening || state.phase === 'think',
    captionLabel: isListening
      ? 'Ucapan sementara'
      : state.phase === 'hello'
        ? 'Ucapan pelanggan'
        : 'Ucapan selesai',
    words,
    totalRupiah: isReplying ? line.totalRupiah : (previous?.totalRupiah ?? 0),
  };
}

/** Tiang pesan drive-thru yang memutar contoh percakapan. */
export function OrderPost({ isPaused, onTogglePause }: OrderPostProps) {
  const prefersReducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const demo = useOrderPostDemo(isPaused || prefersReducedMotion);
  const screen = describeScreen(prefersReducedMotion ? ORDER_POST_FINAL : demo);
  const status = describeBotMode(screen.mode, {
    isCustomerSpeaking: screen.isCustomerSpeaking,
    isSessionLoading: false,
  });

  return (
    <figure className="m-0 flex flex-col items-center">
      <p className="sr-only">
        Contoh percakapan: pelanggan memesan satu Cheeseburger tanpa acar dan satu Ice Lemon Tea,
        lalu mengonfirmasi pesanan dengan total Rp40.000.
      </p>
      <div className="order-post" aria-hidden="true">
        <div className="order-post-grille" />
        <div className="relative flex min-h-[330px] flex-col items-center gap-1.5 overflow-hidden rounded-[18px] bg-night p-3 text-night-ink shadow-[inset_0_0_0_1px_#2c2730]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#342f37] bg-night-chip px-2.5 py-1 text-[11px] font-semibold">
            <span className="status-dot" data-tone={status.tone} data-pulse={status.pulse} />
            {status.label}
          </span>

          <BotAvatar mode={screen.mode} size="compact" />

          <div
            className={`w-full rounded-xl bg-paper px-3 pt-2 pb-2.5 text-paper-ink transition-opacity duration-300 ${screen.isReplyDimmed ? 'opacity-50' : ''}`}
          >
            <p className="text-[9px] font-extrabold tracking-[0.12em] text-brand-dark uppercase">
              Asisten
            </p>
            <p className="mt-0.5 text-[12.5px] leading-snug font-medium">{screen.reply}</p>
          </div>

          <div className="mt-auto w-full text-center">
            <p
              className={`text-[9px] font-extrabold tracking-[0.12em] uppercase ${screen.isListening ? 'text-voice-soft' : 'text-night-faint'}`}
            >
              {screen.captionLabel}
            </p>
            <div className="mt-0.5 flex min-h-[22px] flex-wrap justify-center gap-x-[0.26em] text-sm leading-snug font-bold">
              {screen.words.map((word, index) => (
                <span key={index} className="caption-word">
                  {word}
                </span>
              ))}
              {screen.isListening && <span className="caption-caret" />}
            </div>
          </div>

          <div className="flex w-full items-center justify-between rounded-lg bg-night-chip px-2.5 py-1.5 font-receipt text-xs">
            <span className="text-night-muted">TOTAL</span>
            <span className="inline-flex items-center gap-2">
              {screen.isSubmitted && <span className="order-post-stamp">DIKIRIM</span>}
              {formatRupiah(screen.totalRupiah)}
            </span>
          </div>
        </div>
        <div className="order-post-mic" data-active={screen.isListening}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0" />
            <path d="M12 18v3" />
          </svg>
        </div>
      </div>
      <div className="order-post-stand" aria-hidden="true" />

      <figcaption className="flex items-center gap-3 pt-3.5 pb-4.5 font-receipt text-xs text-white">
        Contoh percakapan di tiang pesan
        {!prefersReducedMotion && (
          <button
            type="button"
            onClick={onTogglePause}
            aria-pressed={isPaused}
            className="min-h-9 rounded border-[1.5px] border-white/60 px-3 font-receipt text-xs text-white transition hover:border-white"
          >
            {isPaused ? 'Putar' : 'Jeda'}
          </button>
        )}
      </figcaption>
    </figure>
  );
}
