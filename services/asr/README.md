# services/asr

Transkripsi **streaming** bahasa Indonesia untuk titik pemesanan drive-thru.
Berjalan lokal dengan [faster-whisper](https://github.com/SYSTRAN/faster-whisper)
— tidak memakai API ASR pihak ketiga.

Audio dikirim browser **langsung** ke service ini lewat WebSocket, tidak lewat
NestJS, supaya tidak ada hop tambahan yang menambah jeda.

```bash
pip install -r requirements.txt
pip install torch --index-url https://download.pytorch.org/whl/cu124  # GPU
python -m uvicorn app.main:app --port 8001
```

## Protokol `/ws/asr`

| Arah | Isi |
| --- | --- |
| klien → server | frame biner **PCM16 little-endian, mono, 16 kHz** |
| klien → server | `{"type":"end"}` akhiri ucapan · `{"type":"reset"}` buang buffer |
| server → klien | `{"type":"ready","sample_rate":16000,"format":"pcm_s16le_mono"}` |
| server → klien | `{"type":"partial","committed":"…","pending":"…","text":"…"}` |
| server → klien | `{"type":"final","text":"…","tail_latency_ms":…}` |

`committed` adalah teks yang **tidak akan berubah lagi**; `pending` masih bisa
berubah. OCB sebaiknya menampilkan `committed` dengan warna normal dan
`pending` lebih redup, supaya layar tidak berkedip saat pelanggan bicara.

## Cara kerjanya

**LocalAgreement-2.** Masalah dasar streaming ASR: selama orang masih bicara,
hipotesis model berubah-ubah, jadi kalau layar menampilkan apa pun keluarannya,
teksnya terlihat berkedip dan menulis ulang dirinya. Solusinya: sebuah kata
baru dianggap final setelah muncul **sama di dua transkripsi berturut-turut**.
Sisanya ditandai sementara.

**VAD berbasis energi.** Hening `ASR_SILENCE_MS` setelah ada suara menandai
akhir ucapan dan memicu hasil final. Cukup untuk kios yang mikrofonnya dekat
mulut; untuk lingkungan bising ganti dengan Silero VAD.

**Penangkal halusinasi.** Diberi audio hening, Whisper mengisinya dengan frasa
dari data latihnya — dalam bahasa Indonesia hampir selalu "Terima kasih",
warisan subtitle YouTube. Tiga lapis pencegahan:

1. Audio baru ditranskripsi setelah terkumpul suara sepanjang
   `ASR_MIN_SPEECH_MS`, jadi derau sesaat tidak memicu transkripsi kesunyian.
2. Segmen dengan `no_speech_prob` di atas `ASR_NO_SPEECH_THRESHOLD` dibuang —
   penilaian model itu sendiri bahwa potongan ini bukan ucapan.
3. Frasa halusinasi yang khas disaring lewat daftar di `streaming.py`.

Kalau ucapan pelan ikut terbuang, turunkan `ASR_VAD_THRESHOLD` (mis. `0.012`)
atau `ASR_MIN_SPEECH_MS`.

**Prompt menu.** Nama menu dan aliasnya dari `services/nlu/data/menu.json`
dikirim sebagai `initial_prompt`. Whisper cenderung menulis nama produk
sekenanya ("ayam krispi" → "ayam christy"); menyebut istilahnya lebih dulu
menggeser bias itu tanpa melatih ulang model.

**Jendela bergerak.** Buffer dipotong pada `ASR_WINDOW_SECONDS` supaya biaya
transkripsi tidak tumbuh seiring panjang percakapan.

## Setelan

| Env | Bawaan | Arti |
| --- | --- | --- |
| `ASR_MODEL` | `small` | `tiny`/`base`/`small`/`medium`/`large-v3` |
| `ASR_DEVICE` | `auto` | `cuda` / `cpu` |
| `ASR_COMPUTE_TYPE` | otomatis | `float16` di GPU, `int8` di CPU |
| `ASR_LANGUAGE` | `id` | |
| `ASR_BEAM_SIZE` | `1` | naikkan untuk akurasi, turunkan untuk kecepatan |
| `ASR_CHUNK_MS` | `600` | transkripsi ulang tiap sekian ms audio baru |
| `ASR_WINDOW_SECONDS` | `12` | panjang jendela audio |
| `ASR_SILENCE_MS` | `700` | hening sepanjang ini = ucapan selesai |
| `ASR_VAD_THRESHOLD` | `0.02` | ambang energi RMS |
| `ASR_MIN_SPEECH_MS` | `400` | suara minimum sebelum audio layak ditranskripsi |
| `ASR_NO_SPEECH_THRESHOLD` | `0.5` | buang segmen yang model nilai bukan ucapan |
| `ASR_LOG_PROB_THRESHOLD` | `-0.8` | buang segmen dengan keyakinan rendah |

## Uji tanpa browser

```bash
python scripts/stream_file.py rekaman.wav
```

Mengirim WAV seolah-olah mikrofon (potongan 100 ms, tempo waktu nyata) dan
mencetak tiap pembaruan beserta waktunya — dipakai untuk mengukur latensi dan
memeriksa perilaku streaming.

## Hasil sementara

Model `small`, RTX 3060 Laptop (float16), audio 6,1 detik:

| Ukuran | Nilai |
| --- | --- |
| Jeda setelah berhenti bicara | **350 ms** |
| Rata-rata sekali transkripsi | 277 ms (untuk 600 ms audio baru) |
| Real-time factor decode | ~0,46 |

RTF di bawah 1 berarti transkripsi lebih cepat daripada orang bicara — syarat
mutlak agar streaming tidak tertinggal.

**Belum ada angka WER.** Uji di atas memakai suara TTS bahasa Inggris yang
melafalkan kalimat Indonesia (satu-satunya suara yang tersedia di mesin uji),
jadi hanya membuktikan mekanismenya jalan — bukan akurasinya. WER sungguhan
membutuhkan rekaman manusia; untuk matkul Speech Recognition tetap perlu
5 penutur dengan transkrip acuan.
