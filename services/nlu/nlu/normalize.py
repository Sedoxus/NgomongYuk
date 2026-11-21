"""Normalisasi teks dan angka bahasa Indonesia lisan."""

from __future__ import annotations

import re
import unicodedata

#: Angka yang masuk akal untuk pesanan drive-thru (1-10).
NUMBER_WORDS: dict[str, int] = {
    "satu": 1,
    "se": 1,
    "dua": 2,
    "tiga": 3,
    "empat": 4,
    "lima": 5,
    "enam": 6,
    "tujuh": 7,
    "delapan": 8,
    "sembilan": 9,
    "sepuluh": 10,
}

#: Angka bahasa Inggris — pelanggan sering mencampur ("two chicken burger").
ENGLISH_NUMBERS: dict[str, int] = {
    "one": 1,
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
    "ten": 10,
}

#: Bentuk lisan lain yang sering dipakai pelanggan.
QUANTITY_SYNONYMS: dict[str, int] = {
    "sebuah": 1,
    "sebiji": 1,
    "satuan": 1,
    "sepasang": 2,
    "dobel": 2,
    "double": 2,
}

WORD_BY_NUMBER: dict[int, str] = {v: k for k, v in NUMBER_WORDS.items() if k != "se"}

#: Kata pengisi yang sering muncul di ucapan spontan dan di hasil ASR.
FILLERS: tuple[str, ...] = ("eee", "emm", "anu", "apa ya", "hmm", "eh")

#: Salah dengar Whisper yang berulang, dipulihkan sebelum teks masuk model.
#:
#: Lapisan adaptasi domain, bukan koreksi ejaan umum. Syarat masuk daftar ini:
#: kata di kiri nyaris mustahil diucapkan di lajur drive-thru, sementara kata di
#: kanan justru inti perintahnya. "ia" memang kata Indonesia yang sah (kata ganti
#: orang ketiga), tetapi tidak ada pelanggan yang mengucapkannya saat memesan —
#: yang terjadi, "iya" kehilangan satu huruf di ASR.
#:
#: Dampaknya nyata: "ia kirim" terbaca `order_summary`, dan tanpa tanda baca
#: malah `cancel_order` 0,70 — satu salah dengar nyaris membatalkan pesanan.
#:
#: Perbaikan ini berjalan SESUDAH ASR, jadi tidak menyentuh WER sama sekali;
#: yang membaik hanya akurasi pesanan. Keduanya perlu dilaporkan terpisah.
ASR_CONFUSIONS: dict[str, str] = {
    "ia": "iya",
}

_TOKEN_RE = re.compile(r"\w+|[^\w\s]", re.UNICODE)
_CONFUSION_RE = re.compile(
    r"\b(" + "|".join(sorted(ASR_CONFUSIONS, key=len, reverse=True)) + r")\b"
)


def normalize(text: str) -> str:
    """Lowercase, buang aksen, rapikan spasi, pulihkan salah dengar yang dikenal.

    Tidak membuang tanda baca.
    """
    text = unicodedata.normalize("NFKD", text)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = re.sub(r"\s+", " ", text).strip().lower()
    return _CONFUSION_RE.sub(lambda m: ASR_CONFUSIONS[m.group(1)], text)


def tokenize(text: str) -> list[str]:
    """Tokenisasi sederhana berbasis spasi + tanda baca terpisah.

    Dipakai konsisten oleh generator dataset dan parser supaya penomoran tag
    BIO selalu cocok dengan token yang sama.
    """
    return _TOKEN_RE.findall(text)


#: Klitik penentu yang lazim menempel di nama menu saat orang memesan lisan:
#: "es tehnya", "burgernya", "ayam crispynya". Sisa kata minimal 3 huruf supaya
#: kata utuh seperti "punya" atau "hanya" tidak ikut dipotong.
_KLITIK_NYA = re.compile(r"(?<=\w{3})nya\b")


def strip_clitic(text: str) -> str:
    """Buang akhiran -nya dari tiap kata.

    Dipakai sebagai percobaan kedua saat pencocokan menu gagal, bukan sebagai
    normalisasi utama: "-nya" menggeser skor kemiripan turun, dan makin pendek
    nama menunya makin besar gesernya. "Burgernya" jatuh ke 0,80 sementara
    "paket nasi ayamnya" masih 0,91, padahal keduanya sama jelasnya bagi manusia.
    """
    return _KLITIK_NYA.sub("", text)


def parse_quantity(token: str) -> int | None:
    """'2' / 'dua' / 'sepasang' -> 2. Mengembalikan None kalau bukan jumlah."""
    token = token.lower()
    if token.isdigit():
        value = int(token)
        return value if 1 <= value <= 99 else None
    return (
        NUMBER_WORDS.get(token)
        or ENGLISH_NUMBERS.get(token)
        or QUANTITY_SYNONYMS.get(token)
    )


def quantity_to_words(value: int) -> str:
    return WORD_BY_NUMBER.get(value, str(value))
