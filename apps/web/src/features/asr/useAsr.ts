import { useCallback, useEffect, useRef, useState } from 'react';
import { AsrClient, type AsrEvent, type AsrFinal, type AsrState } from './client';

type Options = {
  /** Dipanggil setiap satu ucapan selesai — di sinilah hasil dikirim ke /parse. */
  onFinal?: (result: AsrFinal) => void;
  /** Mulai merekam begitu komponen tampil (mode kios). */
  autoStart?: boolean;
};

type Asr = {
  state: AsrState;
  /** Teks yang sudah terkunci; aman ditampilkan penuh. */
  committed: string;
  /** Masih bisa berubah; tampilkan lebih redup. */
  pending: string;
  /** Tingkat suara 0–1 untuk indikator. */
  level: number;
  error: string | null;
  /** Hasil final terakhir, termasuk angka latensi. */
  lastFinal: AsrFinal | null;
  start: () => void;
  stop: () => void;
  end: () => void;
};

export function useAsr({ onFinal, autoStart = false }: Options = {}): Asr {
  const [state, setState] = useState<AsrState>('idle');
  const [committed, setCommitted] = useState('');
  const [pending, setPending] = useState('');
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [lastFinal, setLastFinal] = useState<AsrFinal | null>(null);

  const clientRef = useRef<AsrClient | null>(null);
  // Callback disimpan di ref supaya klien tidak dibuat ulang tiap render.
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  useEffect(() => {
    const handleEvent = (event: AsrEvent) => {
      if (event.type === 'partial') {
        setCommitted(event.committed);
        setPending(event.pending);
      } else if (event.type === 'final') {
        setCommitted(event.text);
        setPending('');
        setLastFinal(event);
        onFinalRef.current?.(event);
      } else if (event.type === 'reset') {
        setCommitted('');
        setPending('');
      }
    };

    const client = new AsrClient({
      onEvent: handleEvent,
      onLevel: setLevel,
      onError: setError,
      onStateChange: setState,
    });
    clientRef.current = client;

    if (autoStart) void client.start();
    return () => {
      void client.stop();
      clientRef.current = null;
    };
  }, [autoStart]);

  const start = useCallback(() => {
    setError(null);
    void clientRef.current?.start();
  }, []);

  const stop = useCallback(() => {
    void clientRef.current?.stop();
  }, []);

  const end = useCallback(() => {
    clientRef.current?.end();
  }, []);

  return { state, committed, pending, level, error, lastFinal, start, stop, end };
}
