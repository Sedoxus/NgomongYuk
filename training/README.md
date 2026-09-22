# training

Eksperimen deep learning untuk NLU pemesanan drive-thru: **joint intent
classification + slot filling**. Folder ini sengaja terpisah dari
`services/nlu` — di sini tempat melatih dan membandingkan model; yang dikirim
ke service hanyalah hasil ekspornya.

```
training/          latih dan bandingkan  →  artifacts/nlu-model/  →  services/nlu
```

Tidak ada impor silang: folder ini membaca label dari `meta.json` dataset, dan
menyertakan `labels.json` di dalam model yang diekspor, sehingga siapa pun yang
memakai modelnya tidak perlu tahu apa pun tentang proses training.

## Pasang

```bash
python -m pip install -r requirements.txt
```

PyTorch dipasang terpisah sesuai perangkat:

```bash
# GPU NVIDIA (CUDA 12.4)
python -m pip install torch --index-url https://download.pytorch.org/whl/cu124
# CPU saja
python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
```

## Data

Dataset dibuat oleh generator di `services/nlu`, lalu disalin ke sini:

```bash
python ../services/nlu/scripts/generate_dataset.py --total 12000 --out ../services/nlu/data/generated
cp ../services/nlu/data/generated/{train,val,test}.jsonl ../services/nlu/data/generated/meta.json data/
```

`data/` dan `runs/` tidak di-commit — keduanya bisa dibuat ulang dari seed.

## Latih

Semua model dijalankan dengan perintah yang sama, hanya `--model` yang berbeda.
Itu syarat perbandingan terkontrol: input, split, seed, dan hyperparameter
identik, jadi perbedaan hasil benar-benar berasal dari modelnya.

```bash
python -m src.train --model mmbert-base
python -m src.train --model indobert
python -m src.train --model mbert
python -m src.train --model xlmr
python -m src.train --model mmbert-small
```

| Alias | Model Hugging Face |
| --- | --- |
| `mmbert-base` | `jhu-clsp/mmBERT-base` |
| `mmbert-small` | `jhu-clsp/mmBERT-small` |
| `indobert` | `indobenchmark/indobert-base-p1` |
| `indobert-large` | `indobenchmark/indobert-large-p1` |
| `mbert` | `bert-base-multilingual-cased` |
| `xlmr` | `FacebookAI/xlm-roberta-base` |

Untuk beberapa seed (wajib kalau selisih antar model tipis):

```bash
for s in 42 43 44; do python -m src.train --model mmbert-base --seed $s; done
```

### GPU 6 GB (RTX 3060 Laptop)

`mmbert-base` punya ~196M parameter di embedding saja (vocab 256k). Bekukan
embedding supaya muat:

```bash
python -m src.train --model mmbert-base --freeze-embeddings --batch-size 16 --fp16
```

`indobert`, `mbert`, dan `mmbert-small` muat penuh tanpa flag itu.

## Hasil

Tiap run menulis ke `runs/<model>-seed<n>/`:

| File | Isi |
| --- | --- |
| `best.pt` | Checkpoint dengan exact match validasi terbaik |
| `metrics.json` | Metrik test, riwayat per epoch, latensi, jumlah parameter, argumen |
| `labels.json`, `tokenizer/` | Untuk ekspor |

Rangkum semua run jadi satu tabel:

```bash
python -m src.compare --runs runs --out runs/comparison.md
```

Metrik yang dilaporkan: **intent accuracy**, **slot F1** (tingkat span, konvensi
CoNLL seperti IndoNLU), **exact match** (intent benar *dan* semua slot benar —
paling dekat dengan keberhasilan nyata), plus latensi p50/p95 pada batch 1
seperti kondisi kios.

## Kirim model ke service

```bash
python -m src.export --run runs/mmbert-base-seed42 --out artifacts/nlu-model
```

Menghasilkan folder mandiri: `encoder/`, `heads.pt`, `tokenizer/`,
`labels.json`, dan `model_card.json` (berisi metrik test dan argumen training —
supaya angka di laporan selalu bisa ditelusuri ke model yang mana). Folder ini
yang dipindahkan ke `services/nlu`, bukan seluruh isi `training/`.

## Catatan metodologis

Kesalahan yang sering muncul di literatur sejenis adalah membandingkan model
dengan input yang tidak setara, lalu menyimpulkan satu model lebih baik. Di sini
yang dijaga:

- input, split, seed, dan hyperparameter sama untuk semua model;
- tag dievaluasi pada satuan **kata**, bukan subword, karena tiap tokenizer
  memecah kata dengan cara berbeda;
- metrik dilaporkan per kelas slot dan disertai matriks kesalahan intent, bukan
  hanya rata-rata;
- baseline rule-based (`services/nlu/scripts/eval_rules.py`, intent 0,833 /
  slot F1 0,949 / exact 0,794) jadi pembanding — model harus mengalahkannya
  supaya kompleksitas tambahannya bisa dibenarkan.

Dataset sintetis saja belum cukup untuk klaim akhir: siapkan 200–300 kalimat uji
dari manusia sungguhan dan laporkan hasilnya terpisah dari test set sintetis.
