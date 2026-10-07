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

## Protokol `/ws/transcribe`

| Arah           | Isi                                                                          |
| -------------- | ---------------------------------------------------------------------------- |
| klien → server | frame biner **Float32 little-endian, mono, 16 kHz**                          |
| server → klien | `{"type":"status","status":"processing"\|"idle"}`                            |
| server → klien | `{"type":"partial","text":"…","committed":"…","pending":"…","latency_ms":…,"turn_id":"0"}` |
| server → klien | `{"type":"final","text":"…","committed":"…","pending":"","latency_ms":…,"turn_id":"0"}`    |

`turn_id` adalah nomor utterance dalam satu koneksi WebSocket. `committed` adalah teks yang **tidak akan berubah lagi**; `pending` masih bisa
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

**Dua model.** Pratinjau saat pelanggan masih bicara memakai model cepat
(`base`); hasil akhir setelah berhenti memakai model akurat (`small`). Jadi
layar tetap responsif tanpa mengorbankan ketepatan hasil yang dipakai.

**Antrean job.** Inferensi berjalan di thread terpisah lewat `asyncio.to_thread`
supaya event loop tidak terblokir, dan job partial yang sudah basi dibuang —
kalau decode lebih lambat daripada audio masuk, yang menumpuk dibuang, bukan
diproses semua.

## Setelan

| Env                       | Bawaan   | Arti                                       |
| ------------------------- | -------- | ------------------------------------------ |
| `ASR_PARTIAL_MODEL`       | `base`   | model pratinjau (cepat)                    |
| `ASR_FINAL_MODEL`         | `small`  | model hasil akhir (akurat)                 |
| `ASR_DEVICE`              | `cpu`    | set `cuda` untuk GPU — jauh lebih cepat    |
| `ASR_COMPUTE_TYPE`        | otomatis | `float16` di GPU, `int8` di CPU            |
| `ASR_CPU_THREADS`         | `0`      | 0 = biar ctranslate2 yang menentukan       |
| `ASR_NO_SPEECH_THRESHOLD` | `0.5`    | buang segmen yang model nilai bukan ucapan |
| `ASR_MENU_PROMPT`         | `1`      | `0` untuk mematikan prompt menu            |

## Tes

```bash
python -m pytest tests -q
```

## Catatan

Angka latensi bergantung besar pada `ASR_DEVICE`. Di CPU, model `small` untuk
hasil akhir bisa memakan beberapa detik; di GPU jauh lebih cepat.

**Belum ada angka WER.** Untuk matkul Speech Recognition tetap perlu rekaman
5 penutur dengan transkrip acuan — uji dengan suara TTS hanya membuktikan
mekanismenya jalan, bukan akurasinya.
