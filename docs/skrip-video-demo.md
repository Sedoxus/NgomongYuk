# Skrip video demo — NgomongYuk

Untuk konten sosial media (TikTok / Reels / Shorts). Vertikal 9:16, ±55 detik.

Semua kalimat di bawah **sudah diuji lewat sistem sungguhan** pada 18 Oktober
2026 — ASR + IndoBERT + API assistant + Supabase — bukan dikarang. Angka
rupiah yang tertulis adalah angka yang benar-benar keluar.

## Yang membuat demo ini layak ditonton

Semua demo AI bisa menerima pesanan yang rapi. Yang membedakan: **pelanggan
berubah pikiran di tengah jalan.** Itu yang terjadi di drive-thru sungguhan,
dan itu momen paling kuat di video ini. Taruh di tengah, jangan di akhir.

Payoff kedua: tiket muncul sendiri di layar dapur. Itu yang membuktikan ini
sistem, bukan mainan chat.

## Struktur

| Waktu | Bagian | Yang terlihat |
| --- | --- | --- |
| 0:00–0:03 | Kait | Muka kamu, dekat. Tanpa basa-basi. |
| 0:03–0:08 | Klaim | Muka kamu, potong ke layar |
| 0:08–0:42 | Demo | Layar penuh, muka kecil di pojok kiri bawah |
| 0:42–0:48 | Dapur | Layar `/kitchen`, tiket masuk |
| 0:48–0:55 | Penutup | Muka kamu lagi |

## Naskah

### Kait (0:00–0:03)

> "Pernah nggak, pesen di drive-thru terus yang dateng salah?"

Rekam dekat, suara wajar, jangan teriak. Jangan pakai musik di 3 detik pertama
— suara manusia menahan orang lebih lama daripada beat.

### Klaim (0:03–0:08)

> "Gue bikin mesin yang ngerti bahasa Indonesia sehari-hari. Ini real, bukan
> video editan."

### Demo (0:08–0:42) — SATU TAKE, TANPA POTONGAN

Buka `/order`, tekan mikrofon, lalu ucapkan berurutan. Tunggu bot selesai
menjawab sebelum kalimat berikutnya.

| # | Kamu ucapkan | Bot menjawab | Total |
| --- | --- | --- | --- |
| 1 | "Halo." | "Halo! Mau pesan apa?" | – |
| 2 | "Saya mau dua ayam crispy pedas." | "Oke, sudah ditambahkan…" | Rp36.000 |
| 3 | "Sekalian satu burger keju." | menambah Cheeseburger | Rp64.000 |
| 4 | "Minta dua es teh tanpa es." | menambah Es Teh Manis, catatan *tanpa es* | Rp76.000 |
| 5 | **"Jadiin tiga es teh manis."** | **"Jumlah pesanan sudah diperbarui."** | **Rp82.000** |
| 6 | "Udah, itu aja." | membacakan ringkasan, minta konfirmasi | Rp82.000 |
| 7 | "Iya, kirim." | "Pesanan terkonfirmasi dengan nomor …" | – |

Baris 5 adalah inti video. Kalau perlu, beri jeda sepersekian detik sebelum
mengucapkannya — penonton perlu sempat membaca Rp76.000 dulu supaya perubahan
ke Rp82.000 terasa.

### Dapur (0:42–0:48)

Pindah ke `/kitchen`. Tiket masuk dengan nomor yang sama. Jangan diklik
apa-apa dulu — cukup tunjukkan tiketnya muncul sendiri.

### Penutup (0:48–0:55)

> "Satu orang, satu laptop, tiga minggu. Namanya NgomongYuk."

## Kalimat yang JANGAN dipakai

Diuji dan gagal — bot menjawab *"Maaf, aku belum yakin"* dan pesanan tidak
berubah:

| Kalimat | Kenapa gagal |
| --- | --- |
| "Es teh jadi tiga." | titik di akhir ditandai model sebagai nama menu (skor 0,00) → `needs_review` |
| "Jadiin tiga es tehnya." | "es tehnya" cocok ke "Es Teh Manis" hanya 0,80; ambangnya 0,90 |
| "Es teh manisnya jadi tiga." | skor 0,89 — kurang 0,01 |

Yang aman: sebut **nama menu lengkap** ("es teh manis", bukan "es teh"), dan
pakai pola `jadiin {jumlah} {menu}`.

Catatan: "Es teh jadi tiga" **tanpa titik** sebenarnya lolos (skor 1,00). Yang
mematikannya murni tanda baca dari Whisper. Lihat
[temuan-uji-suara.md](temuan-uji-suara.md) butir 4.

## Teknis rekaman

**Suara.** Perlu dua jalur: suaramu (mic) dan suara bot (system audio). Di OBS,
tambahkan **Desktop Audio** dan **Mic/Aux** sebagai dua sumber terpisah supaya
bisa diatur sendiri-sendiri saat edit. Tanpa Desktop Audio, suara bot tidak
ikut terekam.

**Ruangan.** Harus sunyi. ASR memakai ambang RMS 0,01 dan `noiseSuppression`
browser menyala — kipas atau AC bisa membuat kalimat terpotong.

**Layar.** Sembunyikan bookmark bar dan tab lain. Rekam 1920×1080 lalu potong
ke 1080×1920, atau langsung atur jendela browser ke ukuran vertikal.

**Jangan pernah terekam:** terminal yang menampilkan `.env`, VS Code dengan
berkas `.env` terbuka, atau dashboard Supabase. Isinya kredensial sungguhan.

**Jangan dipercepat.** Latensi asli ASR sekitar 270 ms di GPU dan itu sudah
mengesankan. Video demo AI yang dipercepat langsung dicurigai palsu, dan
komentar pertama selalu "ini fake".

**Subtitle.** Bakar ke video, dua warna: ucapanmu satu warna, jawaban bot warna
lain. Mayoritas penonton sosial media menonton tanpa suara.

## Sebelum merekam

1. Nyalakan: web (3000), API (3001), ASR (8001), NLU (8002).
2. Cek `/api/health` dan `/health` di 8001 & 8002 menjawab.
3. Jalankan sekali skenario di atas sebagai gladi bersih — sekalian memastikan
   nomor pesanan tidak bentrok.
4. Kosongkan pesanan sebelum take sungguhan.
