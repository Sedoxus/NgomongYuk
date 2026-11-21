"""Peningkat kualitas transkripsi: prompt menu, penyaring halusinasi, LocalAgreement.

Dipisah dari main.py supaya bisa diuji tanpa memuat model Whisper.
"""

from __future__ import annotations

import json
import os
from functools import lru_cache
from pathlib import Path

MENU_PATH = Path(__file__).resolve().parents[2] / "nlu" / "data" / "menu.json"

#: Kosakata non-menu yang ikut dimasukkan ke prompt.
#:
#: Prompt sebelumnya hanya berisi nama menu, dan hasilnya terlihat jelas saat
#: diuji suara: nama produk tidak pernah salah, tetapi justru kata paling
#: sederhana yang hancur — "tujuh" jadi "tuju", "lima" jadi "rima", "iya" jadi
#: "ia". Whisper dibantu mengenali "Ayam Crispy" tapi dibiarkan menebak angka,
#: padahal angka yang menentukan isi struk dan "iya" yang mengirim pesanan.
ORDER_VOCAB: tuple[str, ...] = (
    "satu",
    "dua",
    "tiga",
    "empat",
    "lima",
    "enam",
    "tujuh",
    "delapan",
    "sembilan",
    "sepuluh",
    "iya",
    "kirim",
    "tidak jadi",
    "batal",
)

#: Frasa yang rutin dikeluarkan Whisper saat diberi audio hening. Berasal dari
#: subtitle YouTube di data latihnya, bukan dari suara pelanggan.
HALLUCINATIONS: frozenset[str] = frozenset(
    {
        "terima kasih",
        "terima kasih telah menonton",
        "terima kasih sudah menonton",
        "terima kasih banyak",
        "terimakasih",
        "thank you",
        "thanks for watching",
        "subscribe",
        "sampai jumpa",
        "jangan lupa subscribe",
        "silakan berlangganan",
        "amin",
        "you",
        "bye",
    }
)


@lru_cache(maxsize=1)
def menu_terms(path: str = str(MENU_PATH)) -> tuple[str, ...]:
    """Nama menu, alias, dan varian dari katalog yang sama dengan NLU."""
    try:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ()
    terms: list[str] = []
    for item in data.get("items", []):
        terms.append(item["name"])
        # terms.extend(item.get("aliases", [])) #command biar prompt nya ga bkin bingung model untuk transcribe suara 
        terms.extend(item.get("variants", []))
    return tuple(dict.fromkeys(terms))  # buang duplikat, pertahankan urutan


@lru_cache(maxsize=1)
def initial_prompt() -> str | None:
    """Prompt yang menggeser bias Whisper ke arah kosakata menu.

    Tanpa ini Whisper menulis nama produk sekenanya ("ayam krispi" jadi
    "ayam christy"), karena nama merek jarang muncul di data latihnya.
    Menyebut istilahnya lebih dulu memperbaiki itu tanpa melatih ulang model.
    """
    if os.getenv("ASR_MENU_PROMPT", "1") == "0":
        return None
    terms = menu_terms()
    if not terms:
        return None
    return (
        "Pesanan drive-thru. Menu: "
        + ", ".join(terms)
        + ". Jumlah: "
        + ", ".join(ORDER_VOCAB)
        + "."
    )


def is_hallucination(text: str) -> bool:
    """True kalau teks ini frasa isian khas Whisper, bukan ucapan sungguhan."""
    return text.strip().strip(".,!?").lower() in HALLUCINATIONS


def common_prefix(previous: list[str], current: list[str]) -> list[str]:
    """Kata-kata yang sama di awal dua hipotesis berturut-turut.

    Inti LocalAgreement-2: sebuah kata baru dianggap final setelah dua
    transkripsi sepakat. Sisanya masih boleh berubah.
    """
    agreed: list[str] = []
    for a, b in zip(previous, current):
        if a.lower().strip(".,?!") != b.lower().strip(".,?!"):
            break
        agreed.append(a)
    return agreed


class TranscriptStabilizer:
    """Pisahkan teks yang sudah pasti dari yang masih berubah, per ucapan."""

    def __init__(self) -> None:
        self._previous: list[str] = []
        self._committed: list[str] = []
        self._utterance_id: int | None = None

    def update(self, text: str, utterance_id: int) -> tuple[str, str]:
        """Kembalikan (committed, pending) untuk satu hasil partial."""
        if utterance_id != self._utterance_id:
            self.reset(utterance_id)

        words = text.split()
        agreed = common_prefix(self._previous, words)
        self._previous = words
        if len(agreed) > len(self._committed):
            self._committed = agreed
        pending = words[len(self._committed) :]
        return " ".join(self._committed), " ".join(pending)

    def reset(self, utterance_id: int | None = None) -> None:
        self._previous = []
        self._committed = []
        self._utterance_id = utterance_id
