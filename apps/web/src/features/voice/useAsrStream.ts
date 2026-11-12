import { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL = import.meta.env.VITE_ASR_WS_URL ?? 'ws://localhost:8001/ws/transcribe';
const TARGET_SAMPLE_RATE = 16_000;
const SPEECH_THRESHOLD = 0.012;
const MAX_SOCKET_BUFFER_BYTES = TARGET_SAMPLE_RATE * Float32Array.BYTES_PER_ELEMENT * 2;

/** `finalizing`: mikrofon sudah mati, server masih memproses ucapan terakhir. */
export type StreamState = 'idle' | 'connecting' | 'listening' | 'finalizing' | 'error';

/**
 * Batas tunggu balasan `closed` dari server setelah klien menekan berhenti.
 * Harus lebih panjang dari batas tunggu server (8 detik) supaya teks terakhir
 * sempat sampai dulu.
 */
const STOP_FALLBACK_MS = 10_000;

type AsrFinalMessage = {
  type: 'final';
  text: string;
  committed: string;
  pending: string;
  latency_ms: number;
  turn_id: string;
};

export type AsrFinalEvent = AsrFinalMessage & { connectionId: string };

type AsrMessage =
  | { type: 'status'; status: 'processing' | 'idle' }
  | {
      type: 'partial';
      text: string;
      committed: string;
      pending: string;
      latency_ms: number;
      turn_id: string;
    }
  | AsrFinalMessage
  | { type: 'closed' }
  | { type: 'error'; message: string };

export function createFinalDelivery(
  onFinal?: (event: AsrFinalEvent) => void,
  connectionId = crypto.randomUUID(),
) {
  const delivered = new Set<string>();
  return (message: AsrMessage): boolean => {
    if (
      message.type !== 'final' ||
      !message.text.trim() ||
      !message.turn_id ||
      delivered.has(message.turn_id)
    ) {
      return false;
    }
    delivered.add(message.turn_id);
    onFinal?.({ ...message, connectionId });
    return true;
  };
}

type WorkletPacket = {
  pcm: Float32Array;
  rms: number;
};

export function appendFinalTranscript(
  current: readonly string[],
  next: string,
  maxItems = 4,
): string[] {
  const normalized = next.trim();
  if (!normalized) return [...current];

  return [...current, normalized].slice(-maxItems);
}

type UseAsrStreamOptions = {
  /** Dipanggil sekali per ucapan selesai — tempat menyambungkan NLU. */
  onFinal?: (event: AsrFinalEvent) => void;
  /** Dipanggil saat mikrofon mulai merekam atau user mulai bersuara (barge-in). */
  onBargeIn?: () => void;
};

export function useAsrStream({ onFinal, onBargeIn }: UseAsrStreamOptions = {}) {
  const [state, setState] = useState<StreamState>('idle');
  const [partial, setPartial] = useState('');
  const [finals, setFinals] = useState<string[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Callback disimpan di ref supaya koneksi tidak dibuat ulang tiap render.
  const onFinalRef = useRef(onFinal);
  useEffect(() => {
    onFinalRef.current = onFinal;
  }, [onFinal]);

  const onBargeInRef = useRef(onBargeIn);
  useEffect(() => {
    onBargeInRef.current = onBargeIn;
  }, [onBargeIn]);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);

  const stopTimerRef = useRef<number | null>(null);

  // Menutup koneksi secara sengaja. wsRef dikosongkan dulu supaya onclose
  // tidak menganggapnya sebagai koneksi yang putus.
  const closeSocket = useCallback(() => {
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    ws?.close(1000);
  }, []);

  const finishStop = useCallback(() => {
    closeSocket();
    setState('idle');
    setIsProcessing(false);
  }, [closeSocket]);

  const stop = useCallback(async () => {
    // Berhenti merekam dulu, supaya suara setelah klik tidak ikut diproses.
    workletRef.current?.disconnect();
    if (workletRef.current) workletRef.current.port.onmessage = null;
    workletRef.current = null;

    sourceRef.current?.disconnect();
    sourceRef.current = null;

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    if (ctxRef.current) {
      await ctxRef.current.close();
      ctxRef.current = null;
    }

    setPartial('');
    setIsSpeaking(false);

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      finishStop();
      return;
    }

    // Koneksi tetap terbuka sampai server membalas `closed`, supaya ucapan
    // yang sudah masuk tetap diproses. Ada batas waktu kalau balasan tak datang.
    setState('finalizing');
    setIsProcessing(true);
    ws.send(JSON.stringify({ type: 'stop' }));
    stopTimerRef.current = window.setTimeout(finishStop, STOP_FALLBACK_MS);
  }, [finishStop]);

  const start = useCallback(async () => {
    // Pastikan tidak ada koneksi lama yang masih menggantung (misal saat finalizing).
    closeSocket();
    onBargeInRef.current?.();
    setError(null);
    setPartial('');
    setLatencyMs(null);
    setIsSpeaking(false);
    setIsProcessing(false);
    setState('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      streamRef.current = stream;

      const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
      ctxRef.current = ctx;
      await ctx.audioWorklet.addModule('/pcm-worklet.js');

      const ws = new WebSocket(WS_URL);
      const deliverFinal = createFinalDelivery((event) => onFinalRef.current?.(event));
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current === ws) setState('listening');
      };
      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        setError('Koneksi ke server suara gagal. Coba mulai lagi.');
        setState('error');
      };
      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        // Ditutup server saat sedang menunggu teks terakhir: itu bukan error.
        if (stopTimerRef.current !== null) {
          finishStop();
          return;
        }
        wsRef.current = null;
        setError('Koneksi suara terputus. Mulai lagi untuk menyambung.');
        setState('error');
      };
      ws.onmessage = (message) => {
        if (wsRef.current !== ws) return;
        const data = JSON.parse(String(message.data)) as AsrMessage;

        if (data.type === 'status') {
          setIsProcessing(data.status === 'processing');
          return;
        }
        if (data.type === 'error') {
          setError(data.message);
          setIsProcessing(false);
          return;
        }
        if (data.type === 'closed') {
          // Server sudah selesai memproses ucapan terakhir.
          finishStop();
          return;
        }

        setIsProcessing(false);
        if (data.type === 'partial') {
          setPartial(data.text);
          setLatencyMs(data.latency_ms);
          return;
        }

        if (deliverFinal(data)) {
          setFinals((current) => appendFinalTranscript(current, data.text));
          setPartial('');
          setLatencyMs(data.latency_ms);
        }
      };

      const source = ctx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(ctx, 'pcm-processor');
      sourceRef.current = source;
      workletRef.current = worklet;

      worklet.port.onmessage = (event: MessageEvent<WorkletPacket>) => {
        const { pcm, rms } = event.data;
        const speaking = rms >= SPEECH_THRESHOLD;
        setIsSpeaking(speaking);
        if (speaking) {
          onBargeInRef.current?.();
        }

        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_SOCKET_BUFFER_BYTES) {
          ws.send(pcm.buffer);
        }
      };

      source.connect(worklet);
      worklet.connect(ctx.destination);
    } catch (reason) {
      await stop();
      setError(reason instanceof Error ? reason.message : 'Gagal memulai rekaman.');
      setState('error');
    }
  }, [closeSocket, stop, finishStop]);

  return {
    state,
    partial,
    finals,
    latencyMs,
    isSpeaking,
    isProcessing,
    error,
    start,
    stop,
  };
}
