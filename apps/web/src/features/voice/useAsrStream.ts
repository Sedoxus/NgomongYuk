import { useCallback, useEffect, useRef, useState } from 'react';

const WS_URL = import.meta.env.VITE_ASR_WS_URL ?? 'ws://localhost:8001/ws/transcribe';
const TARGET_SAMPLE_RATE = 16_000;
const SPEECH_THRESHOLD = 0.012;
const MAX_SOCKET_BUFFER_BYTES = TARGET_SAMPLE_RATE * Float32Array.BYTES_PER_ELEMENT * 2;

type StreamState = 'idle' | 'connecting' | 'listening' | 'error';

type AsrMessage =
  | { type: 'status'; status: 'processing' | 'idle' }
  | { type: 'error'; message: string }
  | { type: 'partial' | 'final'; text: string; latency_ms?: number };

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
  onFinal?: (text: string) => void;
};

export function useAsrStream({ onFinal }: UseAsrStreamOptions = {}) {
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

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const workletRef = useRef<AudioWorkletNode | null>(null);

  /**
   * Nomor sesi rekaman; naik setiap kali sesi dimulai atau dihentikan.
   *
   * Callback worklet dan WebSocket menutup (closure) variabel sesinya sendiri
   * dan memeriksa nomor ini sebelum berbuat apa pun, jadi sisa sesi lama tidak
   * bisa menulis ke layar atau mengirim audio. Tanpa penjaga ini pipeline lama
   * tetap hidup setiap kali mikrofon ditekan ulang atau halaman ditinggalkan:
   * pernah terkumpul sepuluh WebSocket mengalir bersamaan, dan karena server
   * hanya punya satu model_lock, hasil partial selalu basi sebelum sempat
   * dikerjakan — layar tampak diam padahal audionya sampai.
   */
  const sessionRef = useRef(0);

  const stop = useCallback(async () => {
    sessionRef.current += 1;

    workletRef.current?.disconnect();
    if (workletRef.current) workletRef.current.port.onmessage = null;
    workletRef.current = null;

    sourceRef.current?.disconnect();
    sourceRef.current = null;

    if (wsRef.current) {
      // Handler dilepas lebih dulu supaya penutupan ini tidak dibaca sebagai
      // koneksi putus dan memunculkan pesan gangguan.
      wsRef.current.onclose = null;
      wsRef.current.onerror = null;
      wsRef.current.onmessage = null;
      wsRef.current.close(1000);
    }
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
    // Satu sesi pada satu waktu. Memulai selalu membereskan yang sebelumnya,
    // termasuk sesi yang gagal di tengah jalan.
    await stop();
    const session = sessionRef.current;
    const cancelled = () => sessionRef.current !== session;

    setError(null);
    setPartial('');
    setIsSpeaking(false);
    setIsProcessing(false);
    setState('connecting');

    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;

    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      if (cancelled()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;

      ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
      ctxRef.current = ctx;
      await ctx.audioWorklet.addModule('/pcm-worklet.js');
      if (cancelled()) return;

      const ws = new WebSocket(WS_URL);
      ws.binaryType = 'arraybuffer';
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled()) return;
        setState('listening');
      };
      ws.onerror = () => {
        if (cancelled()) return;
        setError('Koneksi ke server suara gagal. Coba mulai lagi.');
        setState('error');
      };
      // Server bisa mati atau direstart di tengah sesi. Tanpa ini layar tetap
      // menulis "siap mendengarkan" padahal tidak ada yang mendengarkan lagi.
      ws.onclose = () => {
        if (cancelled()) return;
        setError('Sambungan ke server suara terputus. Tekan mikrofon untuk menyambung lagi.');
        setState('error');
      };
      ws.onmessage = (message) => {
        if (cancelled()) return;
        const data = JSON.parse(String(message.data)) as AsrMessage;

        if (data.type === 'status') {
          setIsProcessing(data.status === 'processing');
          return;
        }

        // Kegagalan transkripsi di server harus terlihat. Sebelumnya pesan ini
        // jatuh ke cabang 'final' dan `undefined.trim()` melempar di dalam
        // onmessage — koneksi tetap hidup tapi layar diam selamanya.
        if (data.type === 'error') {
          setIsProcessing(false);
          setError(data.message);
          return;
        }

        setIsProcessing(false);
        if (data.type === 'partial') {
          setPartial(data.text);
          return;
        }

        const finalText = data.text ?? '';
        setFinals((current) => appendFinalTranscript(current, finalText));
        setPartial('');
        // Hanya hasil final yang diparsing: teks yang masih berubah cuma
        // membuang komputasi dan membuat pesanan berkedip.
        if (finalText.trim()) onFinalRef.current?.(finalText);
      };

      const source = ctx.createMediaStreamSource(stream);
      const worklet = new AudioWorkletNode(ctx, 'pcm-processor');
      sourceRef.current = source;
      workletRef.current = worklet;

      worklet.port.onmessage = (event: MessageEvent<WorkletPacket>) => {
        if (cancelled()) return;
        const { pcm, rms } = event.data;
        setIsSpeaking(rms >= SPEECH_THRESHOLD);

        if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < MAX_SOCKET_BUFFER_BYTES) {
          ws.send(pcm.buffer);
        }
      };

      source.connect(worklet);
      worklet.connect(ctx.destination);
    } catch (reason) {
      if (cancelled()) return;
      await stop();
      setError(reason instanceof Error ? reason.message : 'Gagal memulai rekaman.');
      setState('error');
    }
  }, [stop]);

  // Meninggalkan halaman harus mematikan mikrofon. Sebelumnya stream, worklet
  // dan WebSocket-nya ikut hidup terus di latar belakang.
  useEffect(() => {
    return () => {
      void stop();
    };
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
