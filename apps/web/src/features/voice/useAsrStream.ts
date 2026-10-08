import { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL = import.meta.env.VITE_ASR_WS_URL ?? 'ws://localhost:8001/ws/transcribe';
const TARGET_SAMPLE_RATE = 16_000;
const SPEECH_THRESHOLD = 0.012;
const MAX_SOCKET_BUFFER_BYTES = TARGET_SAMPLE_RATE * Float32Array.BYTES_PER_ELEMENT * 2;

export type StreamState = 'idle' | 'connecting' | 'listening' | 'error';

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

  const stop = useCallback(async () => {
    workletRef.current?.disconnect();
    if (workletRef.current) workletRef.current.port.onmessage = null;
    workletRef.current = null;

    sourceRef.current?.disconnect();
    sourceRef.current = null;

    wsRef.current?.close(1000);
    wsRef.current = null;

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    if (ctxRef.current) {
      await ctxRef.current.close();
      ctxRef.current = null;
    }

    setState('idle');
    setPartial('');
    setIsSpeaking(false);
    setIsProcessing(false);
  }, []);

  const start = useCallback(async () => {
    onBargeInRef.current?.();
    setError(null);
    setPartial('');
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

        setIsProcessing(false);
        if (data.type === 'partial') {
          setPartial(data.text);
          return;
        }

        if (deliverFinal(data)) {
          setFinals((current) => appendFinalTranscript(current, data.text));
          setPartial('');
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
  }, [stop]);

  return {
    state,
    partial,
    finals,
    isSpeaking,
    isProcessing,
    error,
    start,
    stop,
  };
}
