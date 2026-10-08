type AssistantResponseProps = {
  responseText: string | null;
  needsClarification: boolean;
  error: string | null;
};

export function AssistantResponse({
  responseText,
  needsClarification,
  error,
}: AssistantResponseProps) {
  if (!responseText && !error) return null;

  return (
    <section
      aria-label="Respons asisten"
      aria-live="polite"
      className="rounded-xl border border-brand/20 bg-brand/5 p-4"
    >
      {error ? (
        <p role="alert" className="text-sm leading-6 text-brand">
          {error}
        </p>
      ) : (
        responseText && <p className="text-sm leading-6 text-ink">{responseText}</p>
      )}
      {needsClarification && (
        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-amber-dark">
          Mohon perjelas pesanan Anda.
        </p>
      )}
    </section>
  );
}
