import { useEffect, useState } from 'react';
import { formatElapsed } from '../../../lib/format';

type Props = {
  /** ISO 8601 */
  since: string;
  className?: string;
};

/** Timer "mm:ss" sejak waktu tertentu, update tiap detik. */
export function ElapsedTimer({ since, className = '' }: Props) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <span className={`font-mono tabular-nums ${className}`}>
      {formatElapsed((now - new Date(since).getTime()) / 1000)}
    </span>
  );
}
