/** Sapaan sebelum asisten memberi jawaban pertama di sesi ini. */
const GREETING = 'Halo! Mau pesan apa?';

type AssistantBubbleProps = {
  responseText: string | null;
  needsClarification: boolean;
  error: string | null;
  isSpeaking: boolean;
  /** Disembunyikan selama bot masih meluncur masuk. */
  isHidden: boolean;
  /** Diredupkan saat pelanggan bicara atau ucapan sedang diproses. */
  isDimmed: boolean;
};

export function AssistantBubble({
  responseText,
  needsClarification,
  error,
  isSpeaking,
  isHidden,
  isDimmed,
}: AssistantBubbleProps) {
  const state = isHidden ? 'hidden' : isDimmed ? 'dimmed' : 'shown';

  return (
    <section
      aria-label="Respons asisten"
      aria-live="polite"
      data-state={state}
      className="assistant-bubble relative z-10 mt-1.5 w-full rounded-[22px] bg-paper px-5 pt-4 pb-[18px] text-paper-ink shadow-[0_20px_50px_rgb(0_0_0/45%)] lg:mt-0 lg:mb-10 lg:w-auto lg:max-w-[440px]"
    >
      <span className="assistant-bubble-tail" aria-hidden="true" />
      <div className="relative max-h-[150px] overflow-y-auto lg:max-h-[min(280px,30vh)]">
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-[11px] font-semibold tracking-[0.12em] text-brand-dark uppercase">
            {isSpeaking ? 'Asisten berbicara' : 'Asisten'}
          </span>
          {isSpeaking && (
            <span className="speech-bars" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          )}
        </div>
        {error ? (
          <p
            role="alert"
            className="text-base leading-relaxed font-medium text-brand-dark lg:text-xl"
          >
            {error}
          </p>
        ) : (
          <p className="text-base leading-relaxed font-medium whitespace-pre-line lg:text-xl">
            {responseText ?? GREETING}
          </p>
        )}
        {needsClarification && !error && (
          <p className="mt-2.5 inline-flex rounded-lg bg-paper-mark px-2.5 py-1 text-xs font-semibold tracking-wide text-[#7a4b00] uppercase">
            Mohon perjelas pesanan Anda.
          </p>
        )}
      </div>
    </section>
  );
}
