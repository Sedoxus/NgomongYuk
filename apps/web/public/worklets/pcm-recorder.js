/**
 * AudioWorklet: ubah audio mikrofon jadi PCM16 16 kHz mono.
 *
 * Dijalankan di thread audio terpisah, bukan main thread, supaya render UI
 * tidak pernah menyebabkan audio terputus. ScriptProcessorNode (cara lama)
 * berjalan di main thread dan sudah deprecated.
 *
 * Resampling memakai rata-rata blok: kualitasnya cukup untuk pita suara
 * manusia dan jauh lebih murah daripada filter polyphase.
 */
class PcmRecorder extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.targetRate = options.processorOptions.targetRate || 16000;
    this.ratio = sampleRate / this.targetRate;
    this.buffer = [];
    this.position = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    // Turunkan laju cuplik ke targetRate.
    const out = [];
    while (this.position < channel.length) {
      const start = Math.floor(this.position);
      const end = Math.min(Math.floor(this.position + this.ratio), channel.length);
      let sum = 0;
      for (let i = start; i < end; i += 1) sum += channel[i];
      out.push(end > start ? sum / (end - start) : 0);
      this.position += this.ratio;
    }
    this.position -= channel.length;

    // float32 [-1,1] -> PCM16 little-endian.
    const pcm = new Int16Array(out.length);
    let peak = 0;
    for (let i = 0; i < out.length; i += 1) {
      const s = Math.max(-1, Math.min(1, out[i]));
      pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      if (Math.abs(s) > peak) peak = Math.abs(s);
    }

    this.port.postMessage({ pcm: pcm.buffer, peak }, [pcm.buffer]);
    return true;
  }
}

registerProcessor('pcm-recorder', PcmRecorder);
