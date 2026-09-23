/**
 * AudioWorkletProcessor: mengambil PCM Float32 dari mic dan mengirimnya ke
 * main thread. Berjalan di audio thread (bukan main thread) supaya tidak
 * membebani UI React. Sample dibatch 200ms agar main thread dan WebSocket
 * tidak menerima ratusan pesan kecil per detik.
 *
 * File ini SENGAJA vanilla JS di folder public/ karena browser memuatnya
 * sebagai modul khusus audio thread via `audioContext.audioWorklet.addModule`.
 */
class PcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    // sampleRate is global variable yg udah di declare oleh AudioWorkletProcessor
    this.batchSize = Math.round(sampleRate * 0.2);
    this.batch = new Float32Array(this.batchSize);
    this.offset = 0;
    this.squareSum = 0;
  }

  /**
   * process() dipanggil otomatis oleh browser untuk tiap blok audio (~128
   * sample). inputs[0][0] = channel pertama (mono) berupa Float3`2Array.
   */
  process(inputs) {
    const input = inputs[0];
    if (input && input[0]) {
      // float32Array[]
      const channelData = input[0];
      let sourceOffset = 0;

      while (sourceOffset < channelData.length) {
        const remaining = this.batchSize - this.offset;
        const length = Math.min(remaining, channelData.length - sourceOffset);
        // slicing from sourceOffset to akhir length nya
        const slice = channelData.subarray(sourceOffset, sourceOffset + length);
        this.batch.set(slice, this.offset);

        for (let index = 0; index < slice.length; index += 1) {
          this.squareSum += slice[index] ** 2;
        }

        this.offset += length;
        sourceOffset += length;

        if (this.offset === this.batchSize) {
          const pcm = this.batch;
          const rms = Math.sqrt(this.squareSum / this.batchSize);
          this.port.postMessage({ pcm, rms }, [pcm.buffer]);
          this.batch = new Float32Array(this.batchSize);
          this.offset = 0;
          this.squareSum = 0;
        }
      }
    }
    // return true = tetap hidup, terus proses audio berikutnya.
    return true;
  }
}

registerProcessor('pcm-processor', PcmProcessor);
