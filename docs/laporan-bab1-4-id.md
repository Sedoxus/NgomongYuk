# Technical Report NgomongYuk

COMP6822001 Speech Recognition, Final Project
Draf Bab 1 sampai Bab 4.

Setiap angka teknis diambil dari implementasi, bukan dari dokumentasi model.
Berkas sumbernya dicantumkan agar klaimnya dapat diperiksa ulang bila kode
berubah. Bab 5 sampai 8 menunggu data eksperimen dan user testing.

---

# 1. Introduction

## 1.1 Latar Belakang

Pemesanan di lajur drive-thru di Indonesia masih dilayani kru melalui speaker
intercom. Kru mendengarkan, mengetik pesanan ke terminal POS, lalu membacakannya
ulang untuk konfirmasi, sambil menangani pembayaran dan pengemasan pada jam
sibuk. Kanal speaker itu sendiri buruk: suara mesin kendaraan, angin, dan
intercom berpita sempit sama-sama menurunkan kejelasan suara, sementara kru
mengerjakan dua tugas lain pada saat bersamaan.

Operator quick-service restaurant berada di bawah tekanan biaya yang terus
meningkat. UMP DKI Jakarta 2026 naik 6,17% menjadi Rp5,73 juta per bulan,
sementara PT Fast Food Indonesia (KFC Indonesia) memangkas 1.041 karyawan dan
menutup 20 gerai sepanjang 2025. Di sisi lain, drive-thru tetap strategis: KFC
Indonesia mengoperasikan 164 gerai drive-thru pada 2025 yang menyumbang 5,68%
penjualan.

Automatic Speech Recognition kini cukup akurat untuk mengambil alih tugas
tersebut. Di Amerika Serikat, sekitar 40% interaksi voice AI di drive-thru
selesai tanpa campur tangan kru pada 2026, naik dari 20% pada 2025. Belum ada
sistem setara untuk bahasa Indonesia, padahal pelanggan memesan dengan ragam
lisan sehari-hari yang mencampur bahasa Indonesia, nama produk berbahasa
Inggris, dan partikel percakapan.

## 1.2 Permasalahan Nyata

Pengambilan pesanan di speaker drive-thru adalah hambatan manual yang dilakukan
dalam kondisi akustik buruk oleh orang yang sekaligus mengerjakan tugas lain.
Ini menghasilkan tiga kegagalan yang ketiganya terukur.

**1. Pesanan salah dengar.** Menurut studi tahunan Intouch Insight, akurasi
pesanan drive-thru tercatat **89,3%** pada 2026, naik 2,4 poin persentase dari
86,9% pada 2025. Artinya sekitar **satu dari sembilan pesanan** masih keliru.
Kesalahan itu juga mahal secara waktu: pesanan yang akurat tercatat rata-rata
**49 detik lebih cepat** daripada pesanan yang harus dikoreksi, biaya kesalahan
tidak berhenti pada item yang salah, tetapi merambat ke seluruh antrean di
belakangnya.

**2. Antrean tertahan.** Rata-rata satu kunjungan drive-thru memakan **5 menit
24 detik** pada 2026, dan hampir seluruh perbaikan tahun itu berasal dari
turunnya service time sebesar 10,3 detik. Angka ini menunjukkan bahwa sepuluh
detik pun bernilai pada metrik yang diawasi operator, sehingga tugas pengambilan
pesanan yang bersaing dengan kasir dan pengemasan punya dampak langsung yang
terukur.

**3. Upsell terlewat.** Suggestive selling hanya muncul pada **51,6%** kunjungan
drive-thru pada 2026, turun dari 57,5% tahun sebelumnya. Hampir separuh
pelanggan tidak ditawari apa pun. Analisis tingkat pesanan oleh vendor voice AI
bahkan melaporkan angka yang jauh lebih rendah, yaitu di bawah 10% pesanan memuat
penawaran yang bermakna, meskipun definisi "bermakna" di situ lebih ketat dan
sumbernya punya kepentingan komersial.

Bukti bahwa otomatisasi dapat memperbaiki angka-angka ini sudah muncul. Pada
studi yang sama, gerai yang memakai voice AI mencatat akurasi pesanan **90,8%**,
lebih tinggi daripada rata-rata industri 89,3%, dan naik tajam dari 82,5% pada
2025. Dengan kata lain, sistem suara otomatis tidak lagi sekadar menyamai kru
manusia pada metrik akurasi.

> **Keterbatasan data.** Seluruh angka di atas berasal dari studi pasar Amerika
> Serikat. Sepanjang penelusuran kami, belum ada tolok ukur akurasi pesanan
> drive-thru yang dipublikasikan untuk Indonesia. Ketiadaan itu sendiri
> merupakan bagian dari alasan proyek ini dikerjakan: tidak ada baseline
> berbahasa Indonesia yang bisa dirujuk, sehingga pengukuran harus dilakukan
> sendiri, dan itulah yang dilaporkan pada Bab 5.

## 1.3 Target Pengguna

Sistem ini punya tiga peran yang berbeda, dan ketiganya bukan orang yang sama:

| Peran | Siapa | Kebutuhannya |
| --- | --- | --- |
| Pengguna utama | Kru dan shift leader di gerai | Berkurangnya tugas yang bertumpuk saat jam sibuk; layar yang bisa dipercaya tanpa perlu membacakan ulang pesanan |
| Pengguna akhir | Pelanggan drive-thru berbahasa Indonesia | Dimengerti pada percobaan pertama, termasuk saat berubah pikiran di tengah kalimat |
| Pembayar | Kantor pusat / franchisor QSR | Penghematan biaya tenaga kerja per gerai yang terukur |

Untuk user testing, kelompok yang dapat dijangkau adalah pengguna akhir: penutur
bahasa Indonesia yang memakai layanan drive-thru dan memesan dengan bahasa
sehari-hari yang tidak baku. Merekalah populasi yang ucapannya harus ditangani
sistem, sekaligus populasi yang bisa kami rekrut dan amati langsung.

## 1.4 Rumusan Masalah

Dapatkah sistem speech recognition real-time yang berjalan secara lokal
mentranskripsi pesanan drive-thru berbahasa Indonesia ragam percakapan dengan
akurasi dan responsivitas yang memadai untuk menggantikan pencatatan pesanan
manual, dan apakah sistem itu tetap dapat dipakai di bawah kondisi kebisingan
yang lazim di lajur drive-thru?

## 1.5 Tujuan Proyek

1. Membangun aplikasi ASR real-time yang menghasilkan transkripsi parsial selagi
   pelanggan masih berbicara, dengan inferensi sepenuhnya lokal dan tanpa
   external speech recognition API.
2. Mengadaptasi sistem ke domain drive-thru agar kosakata menu dikenali secara
   andal.
3. Mengevaluasi sistem secara kuantitatif (Word Error Rate, latency
   transkripsi, dan Real-Time Factor) pada kondisi baseline bersih dan minimal
   satu kondisi terdegradasi.
4. Menguji sistem dengan target pengguna nyata, mengumpulkan feedback
   terstruktur, lalu menggabungkannya dengan hasil kuantitatif untuk
   mengidentifikasi kekuatan dan keterbatasan sistem.

## 1.6 Ruang Lingkup

Ruang lingkup di bawah ini menyatakan batas klaim laporan: sejauh mana hasil
yang dilaporkan berlaku, dan di luar batas itu laporan ini tidak mengklaim apa
pun.

**Fungsional.** Sistem menerima ucapan berbahasa Indonesia secara streaming,
menampilkan transkripsi parsial selagi pengguna masih berbicara, menyusun
pesanan dari ucapan itu, mengonfirmasinya secara lisan, lalu meneruskannya ke
layar dapur. Katalog menu dibatasi pada 16 item tetap yang tersimpan di basis
data.

**Teknis.** Seluruh inferensi speech recognition berjalan lokal; tidak ada
external speech recognition API yang dipakai pada jalur mana pun, sesuai Bagian
11 spesifikasi tugas. Bahasa pengenalan dikunci ke bahasa Indonesia, dan sistem
dijalankan pada satu mesin pengembangan ber-GPU yang dirinci pada 4.2.

**Evaluasi.** Pengukuran teknis membandingkan satu kondisi baseline, yaitu
ucapan bersih di ruangan tenang, dengan sekurang-kurangnya satu kondisi
terdegradasi, memakai Word Error Rate beserta latency dan Real-Time Factor.
User testing melibatkan minimal lima pengguna nyata dari kelompok target pada
1.3.

**Di luar lingkup.** Upsell otomatis tidak dikerjakan: sistem hanya merespons
ketika rekomendasi diminta, tidak menawarkan secara proaktif, sehingga masalah
ketiga pada 1.2 disebut tetapi tidak dijawab oleh versi ini. Pemrosesan
pembayaran, penerapan multi-lajur atau multi-gerai, identifikasi pembicara, dan
bahasa selain Indonesia juga berada di luar lingkup.

**Batas penerapan.** Seluruh pengujian berlangsung dalam kondisi simulasi: satu
laptop dengan mikrofon biasa di dalam ruangan, bukan intercom drive-thru dengan
suara mesin kendaraan dan angin. Hasil pada laporan ini karena itu tidak
digeneralisasi langsung ke lajur sungguhan, dan keterbatasan itu dibahas kembali
pada Bab 7.

---

# 2. Speech Recognition Fundamentals

## 2.1 Speech Recognition Concepts

Automatic Speech Recognition memetakan sinyal akustik menjadi deretan kata.
Kerangka klasik yang menjelaskannya adalah **noisy channel model**: pembicara
memiliki kalimat "bersih" `W`, kalimat itu melewati saluran berisik (mulut,
udara, mikrofon, kompresi kanal), dan yang sampai ke sistem adalah sinyal
terdistorsi `O`. Tugas ASR adalah menebak `W` yang paling mungkin menghasilkan
`O`:

```
W* = argmax P(W | O)
```

Dengan kaidah Bayes, ini terurai menjadi dua model terpisah:

```
W* = argmax P(O | W) · P(W)
              └──┬──┘   └─┬─┘
         acoustic model  language model
```

**Acoustic model** menilai seberapa mungkin audio tersebut muncul bila
kalimatnya `W`; **language model** menilai seberapa mungkin kalimat `W` sendiri
diucapkan orang. Komponen kedua inilah yang membedakan *"I scream"* dari
*"ice cream"*, keduanya hampir identik secara akustik, tetapi sangat berbeda
kemungkinannya sebagai kalimat.

Karena ruang kalimat tidak terhingga, pencarian `argmax` tidak dapat dilakukan
menyeluruh. Diperlukan algoritma pencarian seperti **beam search**, dan
parameter `beam_size` yang dipakai sistem ini (Subbab 2.3) adalah pengaturan
langsung atas pencarian tersebut.

Tugas yang diselesaikan sistem ini termasuk **LVCSR (Large Vocabulary
Continuous Speech Recognition)**, dengan ketiga sifatnya:

| Sifat | Artinya | Pada sistem ini |
| --- | --- | --- |
| **Large vocabulary** | Kosakata besar (~64.000 kata), bukan sekadar perintah terbatas | Whisper mengenali kosakata umum bahasa Indonesia, bukan hanya 16 nama menu |
| **Speaker independent** | Bekerja untuk siapa saja tanpa pelatihan khusus | Tidak ada enrolment atau adaptasi per pengguna |
| **Continuous speech** | Kalimat mengalir alami tanpa jeda antar kata | Pelanggan memesan dalam satu kalimat utuh |

Sifat ketiga adalah yang tersulit: dalam ucapan alami, batas antar kata tidak
terdengar sebagai jeda akustik. Sistem harus menentukan sendiri di mana satu
kata berakhir dan kata berikutnya dimulai.

Sistem modern yang dipakai proyek ini bersifat **end-to-end**: satu jaringan
saraf memetakan audio langsung ke teks tanpa acoustic model, lexicon, dan
language model yang terpisah. Konsekuensi praktisnya penting: tidak ada lexicon
yang bisa ditambahi kosakata menu, sehingga adaptasi domain harus ditempuh
dengan cara lain, dijelaskan pada Subbab 2.3.

Mutu hasil ASR diukur dengan **Word Error Rate**, dihitung dari tiga jenis
kesalahan: *substitution* (kata diganti), *deletion* (kata hilang), dan
*insertion* (kata muncul dari tidak ada), dibagi jumlah kata acuan: `WER = (S + D + I) / N`. Penerapan metrik ini beserta kondisi pengukurannya
dibahas pada Bab 5.

## 2.2 Speech Processing

![Gambar 2.1. Pipeline speech recognition NgomongYuk, dari mikrofon sampai teks di layar](gambar/pipeline-asr.png)


Audio ditangkap di browser dan dinormalkan sebelum sampai ke model:

| Properti | Nilai | Alasan |
| --- | --- | --- |
| Sample rate | 16 kHz | Laju yang diharapkan Whisper; resampling dikerjakan `AudioContext` browser |
| Kanal | Mono | Ucapan bersumber tunggal; kanal kedua menambah biaya tanpa informasi |
| Format | PCM float 32-bit, rentang −1,0 sampai 1,0 | Menghindari langkah kuantisasi sebelum inferensi |
| Ukuran frame | 200 ms (3.200 sampel) | Dibatch di AudioWorklet |

**Framing** 200 ms adalah kompromi yang disengaja. Web Audio API mengirim blok
128 sampel (8 ms), yang berarti sekitar 125 pesan WebSocket per detik.
Membatchnya ke 200 ms menurunkannya menjadi lima pesan per detik dan membuat
tiap frame cukup panjang untuk estimasi probabilitas ucapan yang stabil, dengan
ongkos tambahan latency masukan sebesar 200 ms.

Penangkapan audio berjalan di `AudioWorkletProcessor` pada audio thread
tersendiri, bukan di main thread, sehingga proses render React tidak dapat
menyebabkan frame audio terbuang (`apps/web/public/pcm-worklet.js`).

Perlu dicatat bahwa pada arsitektur end-to-end, ekstraksi fitur **tidak**
dilakukan secara manual. Whisper menghitung sendiri log-Mel spectrogram 80 kanal
dari gelombang mentah; tidak ada tahap MFCC terpisah seperti pada pipeline
klasik.

### Voice Activity Detection

VAD menentukan di mana sebuah ucapan dimulai dan berakhir. Sistem memakai
**Silero VAD v6** yang dijalankan sebagai ONNX session yang diambil dari
`faster-whisper` (`services/asr/app/vad.py`).

Silero mensyaratkan jendela tepat 512 sampel (32 ms pada 16 kHz). Karena chunk
WebSocket berukuran 3.200 sampel dan tidak selalu habis dibagi, pembungkusnya
menyimpan buffer sisa serta membawa 64 sampel konteks beserta state tersembunyi
LSTM `(h, c)` berbentuk `(1, 1, 128)` antar pemanggilan. Dengan begitu VAD-nya
bersifat **streaming**: setiap keputusan memakai riwayat akustik, bukan hanya
frame saat itu.

Segmentasi memakai **histeresis**, bukan ambang tunggal
(`services/asr/app/main.py`):

| Parameter | Nilai | Peran |
| --- | --- | --- |
| Ambang masuk | 0,50 | Probabilitas yang diperlukan untuk mulai menganggap audio sebagai ucapan |
| Ambang keluar | 0,35 | Batas lebih rendah untuk *tetap* dianggap ucapan, mencegah getaran di perbatasan |
| Ucapan minimum | 200 ms | Menolak batuk dan bunyi pintu |
| Hening penutup | 700 ms | Mengakhiri satu ucapan |
| Ucapan maksimum | 15 detik | Memaksa hasil final agar layar tidak mandek |

Ambang tunggal membuat detektor berosilasi pada konsonan lirih di akhir kata;
sepasang ambang asimetris mencegah ucapan terpotong di tengah frasa.

Detektor energi RMS tetap dipertahankan sebagai fallback, dipakai hanya bila
ONNX session tidak tersedia atau bila `ASR_VAD_MODE=rms` diset. Endpoint
`/health` melaporkan detektor mana yang aktif, sehingga evaluasi dapat menyebut
kondisi yang benar-benar dijalankannya.

## 2.3 Speech Recognition Pipeline

Rangkaian penuh dari mikrofon sampai teks di layar ditampilkan pada Gambar 2.1
dan terdiri atas enam tahap:

| Tahap | Keluaran | Dikerjakan oleh |
| --- | --- | --- |
| 1. Penangkapan | PCM float32 16 kHz mono | `AudioWorkletProcessor` di browser |
| 2. Framing | Batch 200 ms (3.200 sampel) | `pcm-worklet.js` |
| 3. Pengiriman | Frame biner | WebSocket `/ws/transcribe` |
| 4. Segmentasi | Batas awal-akhir ucapan | Silero VAD streaming |
| 5. Inferensi | Teks partial dan final | Whisper `base` dan `small` |
| 6. Stabilisasi | Teks committed + pending | LocalAgreement-2 |

Tahap 5 bercabang dua dan berjalan dengan pemicu berbeda: jalur partial
dijalankan tiap 600 ms selama pengguna masih berbicara, sedangkan jalur final
baru dijalankan setelah 700 ms hening. Perinciannya pada Subbab 2.5.

Dibandingkan pipeline ASR klasik, pipeline ini **tidak memiliki** tahap
ekstraksi fitur manual, lexicon, maupun language model terpisah, ketiganya
tergabung di dalam model end-to-end.

## 2.4 Selected Model

Sistem memakai **OpenAI Whisper** melalui **faster-whisper**, implementasi ulang
berbasis CTranslate2 yang jauh lebih cepat dan ringan daripada model PyTorch
acuannya.

Pemilihan Whisper didasari tiga hal: model tersedia bebas dan dapat dijalankan
sepenuhnya lokal sesuai larangan external API pada Bagian 11; dilatih
multibahasa sehingga mendukung bahasa Indonesia tanpa pelatihan tambahan; dan
tersedia dalam beberapa ukuran, yang memungkinkan strategi dua model pada
Subbab 2.6.

## 2.5 Model Architecture

Whisper adalah Transformer encoder-decoder yang dilatih pada 680.000 jam audio
multibahasa dengan supervisi lemah. Audio diubah menjadi log-Mel spectrogram 80
kanal; encoder menghasilkan representasi laten; decoder membangkitkan teks
secara autoregresif, dikondisikan oleh token khusus yang memilih tugas dan
bahasa. Proyek ini mengunci bahasanya ke Indonesia (`language="id"`) alih-alih
membiarkan model mendeteksinya sendiri, menghilangkan satu sumber kesalahan
sekaligus satu langkah decoding.

## 2.6 Local Inference

Seluruh inferensi speech recognition berjalan **di mesin lokal**, tanpa
mengirim audio ke layanan mana pun. Model diunduh sekali lalu dimuat ke memori
saat layanan dinyalakan.

| Aspek | Nilai |
| --- | --- |
| Device | CUDA (RTX 3060 Laptop) |
| Compute type | `float16` |
| Fallback | CPU dengan `int8` bila pemuatan GPU gagal |
| Jumlah model dimuat | 2: `base` dan `small`, keduanya menetap di memori |

Fallback ke CPU bukan sekadar pengaman teoretis. Pada Windows, `ctranslate2`
memerlukan `cublas64_12.dll` dan `cudnn64_9.dll` yang sudah ikut terpasang
bersama PyTorch versi CUDA tetapi tidak terdaftar di path pencarian DLL; tanpa
penanganan khusus, sistem diam-diam turun ke CPU. Penanganannya diuraikan pada
Subbab 4.6.

### Dua model berdampingan

Akurasi dan responsivitas saling tarik-menarik, sehingga sistem menjalankan dua
ukuran model dengan tugas berbeda:

| | Partial | Final |
| --- | --- | --- |
| Model | `base` | `small` |
| Pemicu | tiap 600 ms ucapan | hening penutup 700 ms |
| Jendela audio | 3 detik terakhir | seluruh ucapan |
| Beam size | 1 (greedy) | 5 |
| Temperature | 0,0 | bawaan |
| `condition_on_previous_text` | `False` | bawaan |
| Prompt menu | tidak dipakai | dipakai |
| Tujuan | umpan balik segera di layar | hasil yang dipakai menyusun pesanan |

Jalur partial sengaja dipreteli. Menyetel `temperature = 0,0` mematikan
temperature fallback loop Whisper, yang mengulang decoding pada temperature yang
makin tinggi saat keyakinannya rendah dan bisa memakan sepuluh detik atau lebih
di CPU, tidak dapat diterima untuk pratinjau yang harus muncul di bawah
setengah detik. `condition_on_previous_text=False` mencegah kesalahan pada satu
pratinjau merembet ke pratinjau berikutnya.

Perbedaan `beam_size` adalah penerapan langsung dari pencarian pada Subbab 2.1:
partial memakai pencarian greedy satu jalur demi kecepatan, final memakai beam
search lima jalur demi akurasi.

Perlu dicatat, `vad_filter` di dalam `faster-whisper` diaktifkan **hanya** bila
Silero session pada lapisan streaming tidak ada. Menjalankan Silero di lapisan
streaming dan sekali lagi di dalam transcriber berarti membayar komputasi yang
sama dua kali.

## 2.7 Relevant Algorithms

Empat algoritma menentukan perilaku sistem, dan masing-masing menjawab satu
masalah yang spesifik.

**Beam search.** Penerapan langsung dari pencarian pada Subbab 2.1. Decoder
menelusuri beberapa jalur kandidat sekaligus alih-alih selalu mengambil token
berprobabilitas tertinggi. Partial memakai `beam_size = 1` (greedy, satu jalur)
demi kecepatan; final memakai `beam_size = 5` demi akurasi.

**Silero VAD dengan histeresis.** Dijelaskan pada Subbab 2.2. Dua ambang
asimetris (0,50 untuk masuk, 0,35 untuk bertahan) mencegah detektor
berosilasi pada konsonan lirih di akhir kata.

**LocalAgreement-2.** Hasil partial pada dasarnya tidak stabil: setiap jendela
baru dapat menulis ulang teks yang sudah dibaca pengguna. Algoritma ini
menetapkan sebuah kata sebagai final hanya setelah **dua transkripsi
berturut-turut menyepakatinya**; sisanya ditampilkan sebagai bagian yang masih
berubah (`services/asr/app/quality.py`). Efeknya, teks tumbuh ke kanan alih-alih
berkedip.

**Coalescing queue.** Antrean job bukan FIFO biasa. Job partial yang lebih baru
menggantikan partial lama yang belum sempat dikerjakan: pratinjau basi tidak
berguna. Job final tidak pernah dibuang dan sekaligus membatalkan seluruh
partial untuk ucapan yang sama (`services/asr/app/streaming.py`).

### Adaptasi domain

Karena modelnya end-to-end, kosakata menu tidak bisa ditambahkan lewat lexicon.
Sebagai gantinya, pass final memasok daftar menu sebagai **`initial_prompt`**, teks yang disisipkan di depan konteks decoder sehingga nama produk menjadi
kelanjutan yang lebih mungkin. Secara kerangka noisy channel, ini adalah cara
menggeser `P(W)` ke arah kosakata domain tanpa melatih ulang model.

Prompt dibangkitkan dari definisi menu yang sama dengan yang dipakai basis data
dan antarmuka, sehingga perubahan menu merambat otomatis. Prompt hanya
diterapkan pada pass final; pada jalur partial ongkosnya tidak sepadan, karena
hasil partial tidak pernah dipakai untuk menyusun pesanan.

## 2.8 Model Limitations

Ditulis apa adanya, karena justru inilah yang harus diuji pada evaluasi:

- **Kepekaan terhadap derau.** Whisper menurun kualitasnya pada kebisingan latar,
  padahal itulah kondisi yang mendefinisikan lajur drive-thru. Ini menjadi
  variabel eksperimen utama di Bab 5. Sebagai gambaran rentangnya, tingkat
  kesalahan ASR yang dilaporkan Jurafsky & Martin untuk sistem sekitar 2020
  membentang dari 1,4% pada audiobook bersih sampai 81,3% pada rekaman pesta
  makan malam dengan mikrofon jauh, perbedaannya terletak pada kondisi, bukan
  pada mesinnya.
- **Kosakata domain.** Nama produk jarang muncul di distribusi data latih.
  `initial_prompt` meredam, tetapi tidak menghilangkan, masalah ini.
- **Campur kode.** Pencampuran Indonesia-Inggris dalam satu ucapan lazim pada
  nama menu dan merupakan titik lemah yang dikenal pada decoder yang bahasanya
  dikunci.
- **Artefak tanda baca.** Whisper menyisipkan tanda baca akhir kalimat yang tidak
  pernah diucapkan, konsekuensi dari data latihnya yang berupa teks tertulis.
  Secara transkripsi hal ini kosmetik dan tidak dihitung sebagai kesalahan oleh
  WER. Namun token tambahan itu tetap masuk ke lapisan hilir, sehingga berpotensi
  mengganggu sistem yang memperlakukan setiap token sebagai bermakna. Apakah hal
  ini benar-benar terjadi pada sistem ini diuji pada Bab 5.
- **Tidak ada adaptasi pembicara.** Model bersifat speaker-independent dan tidak
  disetel ke suara individu mana pun.
- **Latency berbanding lurus dengan ukuran model dan perangkat keras.** Model
  `small` masih praktis di GPU kelas konsumen; model yang lebih besar akan
  meningkatkan akurasi dengan ongkos latency yang tidak sanggup ditanggung
  aplikasi ini.

---

# 3. System Design

## 3.1 Arsitektur Sistem

![Gambar 3.1. Arsitektur sistem NgomongYuk dan pemetaannya ke enam modul sistem dialog](gambar/arsitektur-sistem.png)

NgomongYuk mengimplementasikan **seluruh enam modul** arsitektur sistem dialog
baku (Jurafsky & Martin, Fig. 26.11). Pemetaannya:

| # | Modul baku | Komponen pada sistem ini |
| --- | --- | --- |
| ① | Automatic Speech Recognition | Whisper via faster-whisper, `services/asr` |
| ② | Spoken Language Understanding | IndoBERT joint intent + slot filling, `services/nlu` |
| ③ | Dialog State Tracker | State sesi di Redis + Postgres, `apps/api/src/session`, `order` |
| ④ | Dialog Policy | `intent-router.ts`, `assistant.service.ts`, `tool-executor.service.ts` |
| ⑤ | Natural Language Generation | `response-templates.ts` |
| ⑥ | Text to Speech | Web Speech API, `useSpeechSynthesis.ts` |

Modul ② memakai paradigma **simple slot filling**: setiap ucapan diklasifikasi
ke salah satu dari 12 intent, dan entitas di dalamnya diekstrak sebagai slot
bertanda BIO. Frame yang diisi untuk pemesanan adalah menu, jumlah, dan varian.

Secara fisik sistem terbagi menjadi lima layanan:

```
┌──────────────┐   WebSocket PCM    ┌──────────────┐
│   Browser    │ ─────────────────▶ │  ASR (8001)  │  Whisper base + small
│  React/Vite  │ ◀───────────────── │   FastAPI    │  Silero VAD
│    (3000)    │   partial/final    └──────────────┘
│              │
│              │   POST /assistant/turns
│              │ ─────────────────▶ ┌──────────────┐    ┌──────────────┐
│              │ ◀───────────────── │  API (3001)  │ ──▶│  NLU (8002)  │
│              │   balasan + order  │   NestJS     │    │   IndoBERT   │
└──────────────┘                    └──────┬───────┘    └──────────────┘
                                           │
                                   ┌───────┴────────┐
                                   ▼                ▼
                            ┌─────────────┐  ┌─────────────┐
                            │  Postgres   │  │    Redis    │
                            │  (Supabase) │  │  (Upstash)  │
                            └─────────────┘  └─────────────┘
```

Pemisahan ASR dan NLU sebagai layanan terpisah disengaja: keduanya punya profil
sumber daya yang sangat berbeda, ASR berat di GPU dan berjalan terus-menerus
per sesi, NLU ringan dan hanya terpanggil sekali per ucapan selesai.

## 3.2 Aliran Data

Satu ucapan pelanggan melewati urutan berikut:

1. **Capture**: AudioWorklet mengambil PCM 16 kHz mono, membatchnya 200 ms.
2. **Stream**: tiap batch dikirim sebagai frame biner lewat WebSocket ke
   `/ws/transcribe`.
3. **Segmentasi**: Silero VAD menilai probabilitas ucapan per chunk; histeresis
   menentukan awal dan akhir ucapan.
4. **Partial**: tiap 600 ms ucapan, 3 detik terakhir ditranskripsi model `base`;
   hasilnya distabilkan LocalAgreement-2 lalu dikirim ke layar.
5. **Final**: setelah 700 ms hening, seluruh ucapan ditranskripsi model `small`
   dengan prompt menu; hasilnya dikirim sebagai `final` beserta `latency_ms`.
6. **Pemahaman**: teks final dikirim ke `POST /api/assistant/turns`; API
   meneruskannya ke NLU, menerima intent + slot.
7. **Keputusan**: intent dirutekan ke tool yang sesuai; state pesanan diperbarui
   dan disimpan.
8. **Jawaban**: balasan teks dibangkitkan, dikirim balik ke browser, diucapkan
   lewat TTS dan ditampilkan.
9. **Konfirmasi**: pada intent `confirm_order`, pesanan mendapat nomor dan
   muncul di layar dapur lewat Server-Sent Events.

## 3.3 Audio Streaming

Kanal audio memakai WebSocket biner, bukan HTTP request berulang, karena
transkripsi harus dimulai sebelum pengguna selesai bicara, persis definisi
real-time pada Bagian 3 spesifikasi tugas.

Pengiriman dibatasi oleh `bufferedAmount`: bila buffer socket melebihi dua detik
audio, frame baru dibuang alih-alih diantrekan. Ini mencegah lag yang menumpuk
bila jaringan melambat, lebih baik kehilangan satu frame daripada menampilkan
transkripsi yang tertinggal jauh di belakang pembicara.

Penghentian memakai protokol dua langkah. Klien mengirim pesan kontrol
`{"type":"stop"}`, server menyelesaikan ucapan terakhir yang masih tertahan,
lalu membalas `closed` sebelum koneksi ditutup. Tanpa ini, kata terakhir
pelanggan hilang karena koneksi putus sebelum hening penutup 700 ms tercapai.
Batas tunggunya `STOP_FLUSH_TIMEOUT_SEC = 8.0` detik.

## 3.4 Preprocessing

Preprocessing pada sistem ini minimal dan disengaja demikian:

| Tahap | Dikerjakan oleh |
| --- | --- |
| Resampling ke 16 kHz | `AudioContext` browser |
| Konversi ke mono | Constraint `channelCount: 1` |
| Echo cancellation & noise suppression | Constraint `getUserMedia` browser |
| Segmentasi ucapan | Silero VAD (Subbab 2.4) |
| Ekstraksi fitur (log-Mel) | Internal Whisper |

Tidak ada normalisasi amplitudo, filter bandpass, atau pengurangan derau
tambahan. Alasannya: Whisper dilatih pada audio dunia nyata yang belum diproses,
dan pra-pemrosesan agresif berisiko menghapus isyarat yang justru dipakai model.

## 3.5 Local ASR Model

Layanan ASR memuat dua model Whisper sekaligus saat dinyalakan dan menahannya
di memori GPU sepanjang hidup proses. Tidak ada pemuatan ulang per permintaan,
karena memuat model `small` memakan beberapa detik, biaya yang tidak dapat
ditanggung sistem real-time.

| | Nilai |
| --- | --- |
| Berkas model | Diunduh sekali dari Hugging Face, lalu dibaca dari cache lokal |
| Penempatan | Keduanya di GPU, `float16` |
| Berbagi | Satu instance model dipakai seluruh koneksi WebSocket |
| Serialisasi | Satu `asyncio.Lock` untuk kedua model |

Keputusan berbagi satu instance antar koneksi, bukan satu instance per
koneksi, diambil karena VRAM terbatas: memuat ulang pasangan model untuk setiap
pelanggan akan menghabiskan memori GPU setelah dua atau tiga sesi.

Konsekuensinya, inferensi antar koneksi saling mengantre. Pada pemakaian
drive-thru satu lajur hal ini tidak menjadi masalah karena hanya ada satu
pembicara pada satu waktu, tetapi membatasi penerapan multi-lajur, sudah
dinyatakan di luar lingkup pada Subbab 1.6.

## 3.6 Inference Pipeline

Satu koneksi WebSocket memiliki satu antrean job dan satu worker. Antreannya
bukan FIFO biasa melainkan **coalescing queue** (`streaming.py`):

- Job **partial** baru **menggantikan** partial lama yang belum dikerjakan: pratinjau yang sudah basi tidak berguna.
- Job **final** tidak pernah dibuang, dan sekaligus membatalkan semua partial
  untuk ucapan yang sama.
- Setiap job membawa `utterance_id`; job dengan id lebih lama dari final terakhir
  dianggap usang dan dilewati.

Inferensi berjalan di thread terpisah lewat `asyncio.to_thread` agar event loop
tetap responsif, dan diserialkan dengan satu `asyncio.Lock` karena kedua model
berbagi GPU yang sama.

## 3.7 Real-Time Transcription

Transkripsi yang dikirim ke layar dibagi dua bagian: **committed** (sudah
disepakati dua transkripsi berturut-turut) dan **pending** (masih dapat berubah).
Pembagian ini membuat teks tumbuh ke kanan alih-alih berkedip dan menulis ulang
dirinya sendiri.

Tiga penjaga mencegah halusinasi muncul di layar: gerbang ucapan minimum sebelum
job diantrekan, penolakan segmen dengan `no_speech_prob` di atas 0,5, dan daftar
hitam frasa (`services/asr/app/quality.py`).

## 3.8 Antarmuka Aplikasi

Aplikasi memiliki empat halaman:

| Halaman | Peran | Pengguna |
| --- | --- | --- |
| `/` Landing | Penjelasan dan demo | Umum |
| `/order` | Pemesanan suara + Order Confirmation Board | Pelanggan |
| `/menu` | Papan menu 16 item | Pelanggan |
| `/kitchen` | Kitchen Display System | Kru dapur |

Halaman `/order` memenuhi tiga unsur antarmuka yang diminta Bagian 10
spesifikasi tugas: **teks transkripsi langsung**, **status** (siap mendengarkan,
suara terdeteksi, memproses), dan **latency** dalam milidetik.

Layar dapur mengikuti praktik Kitchen Display System nyata: hanya menampilkan
pesanan aktif, diurutkan dari yang paling lama menunggu, dengan delapan slot
terlihat dan sisanya mengantre. Tidak ada harga, dapur tidak memerlukannya.
Pembaruan dikirim lewat Server-Sent Events sehingga tiket baru muncul tanpa
perlu memuat ulang.

---

# 4. Implementation

## 4.1 Lingkungan Pengembangan

Proyek disusun sebagai **monorepo** npm workspaces dengan enam bagian:

| Direktori | Isi | Bahasa |
| --- | --- | --- |
| `apps/web` | Antarmuka pelanggan dan dapur | TypeScript + React |
| `apps/api` | Orkestrasi asisten, pesanan, sesi | TypeScript + NestJS |
| `packages/contracts` | Skema bersama antar layanan | TypeScript + Zod |
| `services/asr` | Layanan speech recognition | Python |
| `services/nlu` | Layanan pemahaman bahasa | Python |
| `training` | Pelatihan dan ekspor model NLU | Python + PyTorch |

`packages/contracts` berisi definisi Zod yang dipakai web maupun API, sehingga
perubahan bentuk data yang tidak kompatibel tertangkap saat kompilasi, bukan
saat runtime.

## 4.2 Perangkat Keras

| Komponen | Spesifikasi |
| --- | --- |
| GPU | NVIDIA GeForce RTX 3060 Laptop, driver 596.36 |
| CUDA | 12.4 |
| Sistem operasi | Windows 11 |
| Mikrofon | Headset Logitech G733 (nirkabel) dan mikrofon internal laptop |

Penggunaan headset bukan sekadar soal kualitas suara. Sistem memiliki fitur
*barge-in* yang membatalkan TTS begitu mikrofon menangkap suara; bila suara bot
keluar lewat speaker, mikrofon mendengarnya sendiri dan bot memotong ucapannya
sendiri. Headset menghilangkan jalur umpan balik itu.

## 4.3 Perangkat Lunak dan Pustaka

**Layanan ASR** (Python 3.10)

| Pustaka | Versi | Peran |
| --- | --- | --- |
| `faster-whisper` | 1.2.1 | Inferensi Whisper |
| `ctranslate2` | 4.8.2 | Mesin inferensi di balik faster-whisper |
| `onnxruntime` | 1.30.0 | Menjalankan Silero VAD |
| `numpy` | 2.5.3 | Pemrosesan buffer audio |
| `fastapi` / `uvicorn` | 0.141.1 / 0.53.0 | Server WebSocket dan HTTP |

**Layanan NLU** (Python 3.10)

| Pustaka | Versi | Peran |
| --- | --- | --- |
| `torch` | 2.6.0+cu124 | Inferensi model |
| `transformers` | 5.17.0 | Tokenizer dan encoder IndoBERT |
| `rapidfuzz` | ≥3.10 | Pencocokan fuzzy nama menu ke katalog |
| `fastapi` / `uvicorn` | ≥0.115 / ≥0.32 | Server HTTP |

**Aplikasi web**

| Pustaka | Versi |
| --- | --- |
| React | 19.2.8 |
| Vite | 8.3.0 |
| TypeScript | 5.9.3 |
| Tailwind CSS | 4.2.3 |
| Zustand | 5.0.11 |
| Vitest | 5.0.1 |

**API**

| Pustaka | Versi |
| --- | --- |
| NestJS | 11.0.1 |
| Prisma | 7.9.1 |
| Zod | 4.6.5 |
| Jest | 30.0.0 |

Basis data memakai PostgreSQL terkelola (Supabase) dan Redis terkelola (Upstash)
untuk state sesi.

## 4.4 Konfigurasi Model

### Model ASR

| Parameter | Partial | Final |
| --- | --- | --- |
| Ukuran model | `base` | `small` |
| Device | CUDA | CUDA |
| Compute type | `float16` | `float16` |
| Beam size | 1 | 5 |
| Language | `id` | `id` |
| `no_speech_threshold` | 0,5 | 0,5 |

Terdapat fallback otomatis ke CPU dengan `compute_type=int8` bila pemuatan GPU
gagal, sehingga sistem tetap berjalan, meskipun lebih lambat, di mesin tanpa GPU.

### Model NLU

Model dilatih sendiri untuk proyek ini, bukan diambil jadi:

| Properti | Nilai |
| --- | --- |
| Base model | `indobenchmark/indobert-base-p1` |
| Tugas | Joint intent classification + slot filling |
| Jumlah intent | 12 |
| Tag BIO | 11 |
| Epoch | 5 |
| Batch size | 32 |
| Learning rate encoder | 3 × 10⁻⁵ |
| Learning rate head | 1 × 10⁻³ |
| Weight decay | 0,01 |
| Warmup ratio | 0,1 |

Hasil pada test set (n = 795):

| Metrik | Nilai |
| --- | --- |
| Intent accuracy | 0,9887 |
| Slot F1 | 0,9987 |
| Exact match | 0,9874 |
| Latency p50 | 12,15 ms |
| Latency p95 | 16,19 ms |

> **Peringatan penting.** Angka-angka ini diukur pada **data sintetis** yang
> dibangkitkan dari template, bukan pada ucapan manusia nyata hasil ASR. Angka
> setinggi itu mencerminkan keteraturan data latih, bukan kesiapan di dunia
> nyata, dan **tidak boleh** dibaca sebagai performa sistem. Evaluasi yang
> sahih atas jalur ucapan nyata dilaporkan pada Bab 5.

## 4.5 Implementasi Aplikasi

Antarmuka pemesanan dibangun di sekitar satu hook, `useAsrStream`, yang
mengelola seluruh siklus hidup sesi suara: izin mikrofon, AudioContext,
AudioWorklet, WebSocket, dan pembersihannya. Hasil final dikirim ke API lewat
`useVoiceSession`, yang menyimpan `sessionId` dan nomor giliran.

State pesanan **tidak** disimpan di frontend. Browser hanya menampilkan apa yang
dikembalikan API, sehingga layar pelanggan dan layar dapur selalu membaca sumber
yang sama.

Layar dapur berlangganan `GET /api/orders/kitchen/events` lewat Server-Sent
Events, dengan pemuatan ulang penuh saat sambungan tersambung kembali.

## 4.6 Keputusan Teknis

Enam keputusan yang paling berpengaruh, beserta alasannya:

**1. Dua model ASR, bukan satu.** Satu model tidak bisa sekaligus cepat dan
akurat. Memakai `base` untuk pratinjau dan `small` untuk hasil akhir memberi
umpan balik di bawah setengah detik tanpa mengorbankan akurasi hasil yang
dipakai menyusun pesanan.

**2. Silero VAD menggantikan ambang RMS.** Ambang energi tidak dapat membedakan
suara manusia dari suara mesin kendaraan, keduanya hanya "energi di atas
ambang". Silero memberi probabilitas ucapan, bukan sekadar kenyaringan. RMS
dipertahankan sebagai fallback.

**3. Histeresis dua ambang.** Satu ambang membuat detektor berosilasi pada
konsonan lirih di akhir kata sehingga ucapan terpotong di tengah frasa.

**4. Partial tanpa prompt dan dengan `temperature=0,0`.** Temperature fallback
loop Whisper dapat memakan sepuluh detik atau lebih saat keyakinan rendah;
biayanya tidak sepadan untuk hasil yang tidak pernah dipakai menyusun pesanan.

**5. State pesanan di backend, bukan di frontend.** Mula-mula pesanan disusun di
browser. Pendekatan itu ditinggalkan karena layar dapur memerlukan sumber yang
sama, dan dua salinan state akan menyimpang.

**6. Registrasi pustaka CUDA secara manual.** Di Windows, `ctranslate2`
memerlukan `cublas64_12.dll` dan `cudnn64_9.dll` yang sebenarnya sudah ikut
terpasang bersama PyTorch versi CUDA tetapi tidak terdaftar di path pencarian
DLL. `services/asr/app/cuda.py` mendaftarkannya lewat `os.add_dll_directory`.
Tanpa ini sistem diam-diam turun ke CPU.

> **Catatan kepatuhan.** Seluruh inferensi **speech recognition** berjalan lokal,
> sesuai larangan external speech recognition API pada Bagian 11. Untuk keluaran
> suara, sistem memakai Web Speech API bawaan browser
> (`window.speechSynthesis`) dengan `lang = 'id-ID'`. Perlu dicatat secara
> terbuka bahwa sebagian browser menyintesis suara secara lokal sementara
> sebagian lain meneruskannya ke layanan daring milik vendor. Larangan pada
> Bagian 11 hanya menyangkut *speech recognition*, bukan *speech synthesis*,
> sehingga penggunaan ini tidak melanggar ketentuan, namun ketergantungannya
> dicatat di sini sebagai keterbatasan.


---

# Daftar Referensi

Ditaruh di bagian paling akhir laporan. Setiap entri disertai keterangan
singkat tentang apa sumbernya dan bagian mana yang memakainya.

**1. Intouch Insight, *26th Annual Drive-Thru Study* (2026)**
Studi tahunan berbasis kunjungan mystery shopper ke gerai QSR di Amerika
Serikat, dijalankan bersama QSR Magazine sejak 2001. Mengukur akurasi pesanan,
total waktu kunjungan, service time, dan tingkat suggestive selling per merek.
*Dipakai di Subbab 1.1 dan 1.2* untuk angka akurasi 89,3%, waktu kunjungan 5
menit 24 detik, tingkat suggestive selling 51,6%, serta perbandingan gerai
voice AI (90,8%).
https://go.intouchinsight.com/hubfs/website/intouch-insight/resources/reports/drive-thru/2026-intouch-insight-drive-thru-study-report.pdf

**2. Intouch Insight, *Drive-Thru Study Benchmark* (2023)**
Edisi terdahulu dari studi yang sama. Dirujuk khusus untuk temuan bahwa pesanan
akurat rata-rata 49 detik lebih cepat daripada pesanan yang harus dikoreksi, angka yang tidak diulang pada edisi 2026.
*Dipakai di Subbab 1.2.*
https://go.intouchinsight.com/reports/drive-thru-study/benchmark-2023

**3a. QSR Magazine, *The 2025 QSR Drive-Thru Report* dan *The 2026 QSR Drive-Thru Report***
Laporan tahunan hasil kerja sama QSR Magazine dan Intouch Insight. Sumber angka
Order Confirmation Board: tingkat kehadiran 44,4%, akurasi 64% saat isi layar
keliru, dan 93% versus 88% untuk pelanggan yang diminta/tidak diminta
mengonfirmasi layar.
*Dipakai di Subbab 1.4.*
https://www.qsrmagazine.com/story/the-2026-qsr-drive-thru-report/

**3b. Intouch Insight, *2022 Drive-Thru Study***
Sumber temuan bahwa kehadiran OCB saja hanya menaikkan akurasi sekitar 2%,
sementara meminta pelanggan memeriksa layar menaikkannya 7,5%.
*Dipakai di Subbab 1.4.*
https://www.intouchinsight.com/blog/2022-drive-thru-study

**3c. QSR Magazine, "Fewer Than 10 Percent of Drive-Thru Orders Include an Upsell"**
Artikel industri yang melaporkan analisis tingkat pesanan oleh vendor voice AI.
Angkanya jauh lebih rendah daripada Intouch Insight karena definisi "penawaran
bermakna" yang lebih ketat, dan sumbernya punya kepentingan komersial pada
kesimpulan tersebut. Dicantumkan sebagai pembanding, bukan sebagai angka acuan.
*Dipakai di Subbab 1.2.*
https://www.qsrmagazine.com/story/fewer-than-10-percent-of-drive-thru-orders-include-an-upsell-heres-why/

**4. PT Fast Food Indonesia Tbk, Laporan Keuangan Q3 2025**
Laporan keuangan publik pemegang waralaba KFC di Indonesia. Sumber angka
pemangkasan 1.041 karyawan dan penutupan 20 gerai sepanjang 2025.
*Dipakai di Subbab 1.1.*

**5. KFC Indonesia, Laporan Tahunan 2025**
Sumber jumlah 164 gerai drive-thru dan kontribusinya sebesar 5,68% terhadap
penjualan.
*Dipakai di Subbab 1.1.*

**6. Kementerian Ketenagakerjaan RI, Penetapan UMP 2026**
Sumber kenaikan UMP DKI Jakarta sebesar 6,17% menjadi Rp5,73 juta per bulan.
*Dipakai di Subbab 1.1.*

**7. Radford, A., dkk., *Robust Speech Recognition via Large-Scale Weak Supervision* (OpenAI, 2022)**
Makalah asli Whisper. Sumber penjelasan arsitektur encoder-decoder Transformer,
pelatihan pada 680.000 jam audio multibahasa dengan supervisi lemah, dan
representasi log-Mel spectrogram 80 kanal.
*Dipakai di Subbab 2.4.*
https://arxiv.org/abs/2212.04356

**8. SYSTRAN, faster-whisper**
Implementasi ulang Whisper berbasis CTranslate2 yang dipakai sistem ini untuk
inferensi lokal. Juga menjadi sumber ONNX session Silero VAD yang dipakai
lapisan streaming.
*Dipakai di Subbab 2.3, 2.4, dan 2.5.*
https://github.com/SYSTRAN/faster-whisper

**9. Silero Team, Silero VAD**
Model voice activity detection yang dipakai untuk segmentasi ucapan secara
streaming. Mensyaratkan jendela 512 sampel pada 16 kHz.
*Dipakai di Subbab 2.3.*
https://github.com/snakers4/silero-vad

**10. Liu, D., dkk., *Low-Latency Sequence-to-Sequence Speech Recognition and Translation by Partial Hypothesis Selection* (2020)**
Sumber strategi LocalAgreement yang dipakai untuk menstabilkan transkripsi
parsial: sebuah kata dianggap final setelah dua transkripsi berturut-turut
menyepakatinya.
*Dipakai di Subbab 2.6.*
https://arxiv.org/abs/2005.11185

---

**Catatan untuk tim.** Entri 4, 5, dan 6 diambil dari slide presentasi kelompok
dan **belum diverifikasi ke dokumen aslinya**. Lengkapi tautan atau nomor
halamannya sebelum laporan dikumpulkan. Entri 1, 2, 3, 7, 8, 9, dan 10 sudah
ditelusuri langsung ke sumbernya.
