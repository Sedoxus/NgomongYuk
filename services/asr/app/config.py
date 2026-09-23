"""Setelan ASR, semuanya bisa diatur lewat environment."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

#: Whisper bekerja pada 16 kHz mono; browser harus mengirim pada laju ini.
SAMPLE_RATE = 16_000

MENU_PATH = Path(__file__).resolve().parents[2] / "nlu" / "data" / "menu.json"


def _menu_terms() -> list[str]:
    """Nama menu + alias, dipakai sebagai `initial_prompt`.

    Whisper cenderung menulis nama produk asing sekenanya ("ayam krispi" jadi
    "ayam christy"). Menyebut istilahnya lebih dulu menggeser bias itu tanpa
    perlu melatih ulang model.
    """
    import json

    try:
        data = json.loads(MENU_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    terms: list[str] = []
    for item in data.get("items", []):
        terms.append(item["name"])
        terms.extend(item.get("aliases", []))
        terms.extend(item.get("variants", []))
    return terms


@dataclass
class Settings:
    #: tiny | base | small | medium | large-v3 — makin besar makin akurat, makin lambat.
    model_size: str = os.getenv("ASR_MODEL", "small")
    device: str = os.getenv("ASR_DEVICE", "auto")
    #: int8 di CPU, float16 di GPU. int8_float16 hemat VRAM di kartu kecil.
    compute_type: str = os.getenv("ASR_COMPUTE_TYPE", "")
    language: str = os.getenv("ASR_LANGUAGE", "id")
    beam_size: int = int(os.getenv("ASR_BEAM_SIZE", "1"))

    #: Transkripsi ulang tiap N milidetik audio baru.
    chunk_ms: int = int(os.getenv("ASR_CHUNK_MS", "600"))
    #: Panjang jendela audio yang dikirim ke model tiap kali transkripsi.
    window_seconds: float = float(os.getenv("ASR_WINDOW_SECONDS", "12"))
    #: Hening selama ini menandai akhir ucapan.
    silence_ms: int = int(os.getenv("ASR_SILENCE_MS", "700"))
    #: Ambang energi RMS untuk mendeteksi suara (0-1).
    vad_threshold: float = float(os.getenv("ASR_VAD_THRESHOLD", "0.02"))
    #: Suara harus terkumpul sepanjang ini sebelum audio layak ditranskripsi.
    #: Mencegah derau sesaat memicu transkripsi atas kesunyian.
    min_speech_ms: int = int(os.getenv("ASR_MIN_SPEECH_MS", "400"))
    #: Segmen dengan no_speech_prob di atas ini dibuang.
    no_speech_threshold: float = float(os.getenv("ASR_NO_SPEECH_THRESHOLD", "0.5"))
    #: Segmen dengan rata-rata log-probabilitas di bawah ini dianggap sampah.
    log_prob_threshold: float = float(os.getenv("ASR_LOG_PROB_THRESHOLD", "-0.8"))

    menu_terms: list[str] = field(default_factory=_menu_terms)

    def resolved_device(self) -> str:
        if self.device != "auto":
            return self.device
        try:
            import torch

            return "cuda" if torch.cuda.is_available() else "cpu"
        except ImportError:
            return "cpu"

    def resolved_compute_type(self) -> str:
        if self.compute_type:
            return self.compute_type
        return "float16" if self.resolved_device() == "cuda" else "int8"

    def initial_prompt(self) -> str | None:
        if not self.menu_terms:
            return None
        return "Pesanan drive-thru. Menu: " + ", ".join(self.menu_terms) + "."


settings = Settings()
