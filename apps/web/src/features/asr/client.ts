/**
 * Klien ASR: mikrofon -> PCM16 16 kHz -> WebSocket services/asr.
 *
 * Audio dikirim langsung ke service ASR, tidak lewat NestJS, supaya tidak ada
 * hop tambahan pada jalur yang paling sensitif terhadap jeda.
 */

export type AsrPartial = {
  type: 'partial';
  /** Teks yang sudah tidak akan berubah lagi. */
  committed: string;
  /** Masih bisa berubah saat pelanggan melanjutkan bicara. */
  pending: string;
  text: string;
};

export type AsrFinal = {
  type: 'final';
  text: string;
  committed: string;
  pending: '';
  audio_ms: number;
  /** Jeda dari pelanggan berhenti bicara sampai teks final. */
  tail_latency_ms: number | null;
  total_ms: number | null;
  decode_count: number;
  avg_decode_ms: number;
};

export type AsrReady = { type: 'ready'; sample_rate: number; format: string; model: string };
export type AsrEvent = AsrReady | AsrPartial | AsrFinal | { type: 'reset' };

export type AsrHandlers = {
  onEvent: (event: AsrEvent) => void;
  /** Tingkat suara 0–1, untuk indikator visual. */
  onLevel?: (peak: number) => void;
  onError?: (message: string) => void;
  onStateChange?: (state: AsrState) => void;
};

export type AsrState = 'idle' | 'connecting' | 'listening' | 'error';

const TARGET_SAMPLE_RATE = 16_000;
const WORKLET_URL = '/worklets/pcm-recorder.js';

function defaultWsUrl(): string {
  const configured = import.meta.env.VITE_ASR_WS_URL;
  if (configured) return configured;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.hostname}:8001/ws/asr`;
}

export class AsrClient {
  private socket: WebSocket | null = null;
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private node: AudioWorkletNode | null = null;
  private state: AsrState = 'idle';

  private readonly handlers: AsrHandlers;
  private readonly url: string;

  constructor(handlers: AsrHandlers, url: string = defaultWsUrl()) {
    this.handlers = handlers;
    this.url = url;
  }

  private setState(state: AsrState): void {
    if (this.state === state) return;
    this.state = state;
    this.handlers.onStateChange?.(state);
  }

  private fail(message: string, cause?: unknown): void {
    // Sertakan penyebab aslinya: tanpa ini "gagal memuat" tidak bisa
    // dibedakan antara file tidak ada, browser tidak mendukung, atau
    // konteks tidak aman.
    const detail = cause instanceof Error ? `${cause.name}: ${cause.message}` : undefined;
    if (cause) console.error('[asr]', message, cause);
    this.setState('error');
    this.handlers.onError?.(detail ? `${message} — ${detail}` : message);
    void this.stop();
  }

  async start(): Promise<void> {
    if (this.state === 'listening' || this.state === 'connecting') return;
    this.setState('connecting');

    try {
      // Minta izin mikrofon lebih dulu: kalau ditolak, jangan buang waktu
      // membuka WebSocket.
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
    } catch (err) {
      this.fail('Izin mikrofon ditolak atau perangkat tidak tersedia', err);
      return;
    }

    try {
      this.context = new AudioContext();
    } catch (err) {
      this.fail('Browser tidak bisa membuka AudioContext', err);
      return;
    }

    if (!this.context.audioWorklet) {
      // Terjadi kalau halaman dibuka lewat http di alamat non-localhost:
      // AudioWorklet hanya tersedia di konteks aman.
      this.fail(
        'AudioWorklet tidak tersedia — buka lewat localhost atau HTTPS, dan pakai browser berbasis Chromium/Firefox terbaru',
      );
      return;
    }

    try {
      await this.context.audioWorklet.addModule(WORKLET_URL);
    } catch (err) {
      this.fail(
        `Gagal memuat pemroses audio dari ${WORKLET_URL} — pastikan dev server web sedang jalan dan file public/worklets ada`,
        err,
      );
      return;
    }

    const socket = new WebSocket(this.url);
    socket.binaryType = 'arraybuffer';
    this.socket = socket;

    socket.onmessage = (event) => {
      try {
        this.handlers.onEvent(JSON.parse(event.data as string) as AsrEvent);
      } catch {
        /* pesan bukan JSON — abaikan */
      }
    };
    socket.onerror = () => this.fail('Koneksi ke layanan suara gagal');
    socket.onclose = () => {
      if (this.state === 'listening') this.setState('idle');
    };

    socket.onopen = () => {
      if (!this.context || !this.stream) return;
      const source = this.context.createMediaStreamSource(this.stream);
      const node = new AudioWorkletNode(this.context, 'pcm-recorder', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        processorOptions: { targetRate: TARGET_SAMPLE_RATE },
      });

      node.port.onmessage = (event: MessageEvent<{ pcm: ArrayBuffer; peak: number }>) => {
        if (socket.readyState === WebSocket.OPEN) socket.send(event.data.pcm);
        this.handlers.onLevel?.(event.data.peak);
      };

      source.connect(node);
      this.node = node;
      this.setState('listening');
    };
  }

  /** Beri tahu server ucapan sudah selesai tanpa memutus koneksi. */
  end(): void {
    this.socket?.send(JSON.stringify({ type: 'end' }));
  }

  /** Buang buffer di server, mis. saat pesanan dibatalkan. */
  reset(): void {
    this.socket?.send(JSON.stringify({ type: 'reset' }));
  }

  async stop(): Promise<void> {
    this.node?.port.close();
    this.node?.disconnect();
    this.node = null;

    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;

    await this.context?.close().catch(() => undefined);
    this.context = null;

    if (this.socket && this.socket.readyState <= WebSocket.OPEN) this.socket.close();
    this.socket = null;

    if (this.state !== 'error') this.setState('idle');
  }
}
