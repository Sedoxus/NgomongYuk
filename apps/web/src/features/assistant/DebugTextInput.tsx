import { useState, type FormEvent } from 'react';

type DebugTextInputProps = {
  disabled: boolean;
  onSubmit: (text: string) => Promise<void>;
};

export function DebugTextInput({ disabled, onSubmit }: DebugTextInputProps) {
  const [text, setText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = text.trim();
    if (!value || disabled || isSubmitting) return;

    setIsSubmitting(true);
    try {
      await onSubmit(value);
      setText('');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={(event) => void handleSubmit(event)}
      className="rounded-[18px] border border-dashed border-night-edge p-4"
    >
      <label
        htmlFor="debug-order-text"
        className="text-xs font-semibold uppercase tracking-wide text-night-muted"
      >
        Input uji untuk development
      </label>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <input
          id="debug-order-text"
          aria-label="Uji pesanan dengan teks"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Contoh: dua ayam krispi"
          className="min-w-0 flex-1 rounded-lg border border-night-edge bg-night-chip px-3 py-2 text-sm text-night-ink outline-none placeholder:text-night-faint focus:border-voice"
          disabled={disabled || isSubmitting}
        />
        <button
          type="submit"
          disabled={disabled || isSubmitting || !text.trim()}
          className="rounded-lg border border-night-edge px-4 py-2 text-sm font-semibold text-night-ink transition hover:border-voice disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? 'Mengirim...' : 'Kirim teks uji'}
        </button>
      </div>
    </form>
  );
}
