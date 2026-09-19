import { useEffect, useState } from 'react';
import { formatElapsed } from '../../../lib/format';

type Props = {
  /** ISO 8601 */
  since: string;
  /** Detik; lewat dari ini timer jadi merah (default 5 menit). */
  warnAfter?: number;
  className?: string;
};

/** Timer "mm:ss" sejak waktu tertentu, update tiap detik. */
export function ElapsedTimer({ since, warnAfter = 300, className = '' }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const seconds = (now - new Date(since).getTime()) / 1000;
  const late = seconds >= warnAfter;

  return (
    <span
      className={`font-mono text-sm tabular-nums ${late ? 'font-medium text-brand' : 'text-ink-muted'} ${className}`}
      title={late ? 'Melewati target waktu' : undefined}
    >
      {formatElapsed(seconds)}
    </span>
  );
}
