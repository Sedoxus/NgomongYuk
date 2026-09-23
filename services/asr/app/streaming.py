"""Transkripsi streaming dengan LocalAgreement.

Masalah dasar streaming ASR: hipotesis berubah-ubah selama orang masih bicara,
jadi kalau layar langsung menampilkan apa pun keluaran model, teksnya berkedip
dan berubah sendiri. LocalAgreement-2 mengatasinya: sebuah kata baru dianggap
**final** setelah muncul sama di dua transkripsi berturut-turut. Sisanya
ditampilkan sebagai teks sementara yang boleh berubah.

Rujukan: Polák dkk., "Incremental Blockwise Beam Search" / whisper_streaming.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

import numpy as np

from .config import SAMPLE_RATE, Settings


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


def is_hallucination(text: str) -> bool:
    cleaned = text.strip().strip(".,!?").lower()
    return cleaned in HALLUCINATIONS


def _common_prefix(a: list[str], b: list[str]) -> list[str]:
    out: list[str] = []
    for x, y in zip(a, b):
        if x.lower().strip(".,?!") != y.lower().strip(".,?!"):
            break
        out.append(x)
    return out


@dataclass
class Hypothesis:
    """Keadaan transkrip saat ini."""

    committed: list[str] = field(default_factory=list)
    pending: list[str] = field(default_factory=list)

    @property
    def committed_text(self) -> str:
        return " ".join(self.committed)

    @property
    def full_text(self) -> str:
        return " ".join([*self.committed, *self.pending]).strip()


class StreamingSession:
    """Satu sesi bicara: audio masuk potong demi potong, teks keluar bertahap."""

    def __init__(self, model, settings: Settings) -> None:
        self.model = model
        self.settings = settings
        self.buffer = np.zeros(0, dtype=np.float32)
        self.hypothesis = Hypothesis()
        self._previous: list[str] = []
        self._samples_since_decode = 0
        self._silence_samples = 0
        self._speech_samples = 0
        self.first_audio_at: float | None = None
        self.last_audio_at: float | None = None
        self.decode_count = 0
        self.decode_seconds = 0.0

    # ----- audio ---------------------------------------------------------------

    def add_audio(self, pcm: np.ndarray) -> None:
        now = time.perf_counter()
        if self.first_audio_at is None:
            self.first_audio_at = now
        self.last_audio_at = now
        self.buffer = np.concatenate([self.buffer, pcm])
        self._samples_since_decode += len(pcm)

        # VAD sederhana berbasis energi: cukup untuk kios yang mikrofonnya dekat
        # mulut. Untuk lingkungan bising, ganti dengan Silero VAD.
        rms = float(np.sqrt(np.mean(pcm**2))) if len(pcm) else 0.0
        if rms >= self.settings.vad_threshold:
            self._speech_samples += len(pcm)
            self._silence_samples = 0
        else:
            self._silence_samples += len(pcm)

        # Jendela dibatasi supaya biaya transkripsi tidak tumbuh terus.
        max_samples = int(self.settings.window_seconds * SAMPLE_RATE)
        if len(self.buffer) > max_samples:
            self.buffer = self.buffer[-max_samples:]

    @property
    def has_speech(self) -> bool:
        """Sudah ada suara cukup panjang untuk layak ditranskripsi.

        Tanpa syarat ini, derau sesaat memicu transkripsi atas kesunyian, dan
        Whisper mengisinya dengan halusinasi ("Terima kasih").
        """
        needed = int(self.settings.min_speech_ms / 1000 * SAMPLE_RATE)
        return self._speech_samples >= needed

    @property
    def should_decode(self) -> bool:
        needed = int(self.settings.chunk_ms / 1000 * SAMPLE_RATE)
        return (
            self._samples_since_decode >= needed
            and len(self.buffer) > 0
            and self.has_speech
        )

    @property
    def is_utterance_end(self) -> bool:
        """Hening cukup lama setelah ada suara sungguhan = ucapan selesai."""
        needed = int(self.settings.silence_ms / 1000 * SAMPLE_RATE)
        return self.has_speech and self._silence_samples >= needed

    # ----- transkripsi ---------------------------------------------------------

    def _transcribe(self) -> list[str]:
        started = time.perf_counter()
        segments, _ = self.model.transcribe(
            self.buffer,
            language=self.settings.language,
            beam_size=self.settings.beam_size,
            initial_prompt=self.settings.initial_prompt(),
            condition_on_previous_text=False,  # cegah teks lama merembet
            vad_filter=False,  # VAD ditangani di sini
            no_speech_threshold=self.settings.no_speech_threshold,
            log_prob_threshold=self.settings.log_prob_threshold,
        )
        words: list[str] = []
        for segment in segments:
            # Model menilai sendiri seberapa mungkin potongan ini bukan ucapan.
            if getattr(segment, "no_speech_prob", 0.0) > self.settings.no_speech_threshold:
                continue
            text = segment.text.strip()
            if is_hallucination(text):
                continue
            words.extend(text.split())
        self.decode_count += 1
        self.decode_seconds += time.perf_counter() - started
        return words

    def decode(self) -> dict | None:
        """Jalankan satu putaran transkripsi; kembalikan pembaruan untuk klien."""
        if not self.should_decode:
            return None
        self._samples_since_decode = 0

        words = self._transcribe()
        # Kata yang muncul sama di dua putaran berturut-turut dianggap final.
        agreed = _common_prefix(self._previous, words)
        self._previous = words

        committed_len = len(self.hypothesis.committed)
        if len(agreed) > committed_len:
            self.hypothesis.committed = agreed
        self.hypothesis.pending = words[len(self.hypothesis.committed) :]

        return {
            "type": "partial",
            "committed": self.hypothesis.committed_text,
            "pending": " ".join(self.hypothesis.pending),
            "text": self.hypothesis.full_text,
        }

    def finalize(self) -> dict:
        """Akhiri ucapan: seluruh hipotesis terakhir jadi final."""
        words = self._transcribe() if len(self.buffer) else self._previous
        self.hypothesis.committed = words
        self.hypothesis.pending = []
        text = self.hypothesis.committed_text

        now = time.perf_counter()
        # Yang penting untuk kios: jeda sejak pelanggan berhenti bicara sampai
        # teks final muncul. Waktu sejak audio pertama hanya mengikuti panjang
        # ucapan, jadi tidak berguna sebagai ukuran responsivitas.
        tail_ms = (
            round((now - self.last_audio_at) * 1000, 1)
            if self.last_audio_at is not None
            else None
        )
        total_ms = (
            round((now - self.first_audio_at) * 1000, 1)
            if self.first_audio_at is not None
            else None
        )

        result = {
            "type": "final",
            "text": text,
            "committed": text,
            "pending": "",
            "audio_ms": round(len(self.buffer) / SAMPLE_RATE * 1000, 1),
            "tail_latency_ms": tail_ms,
            "total_ms": total_ms,
            "decode_count": self.decode_count,
            "avg_decode_ms": round(
                self.decode_seconds / max(1, self.decode_count) * 1000, 1
            ),
        }
        self.reset()
        return result

    def reset(self) -> None:
        self.buffer = np.zeros(0, dtype=np.float32)
        self.hypothesis = Hypothesis()
        self._previous = []
        self._samples_since_decode = 0
        self._silence_samples = 0
        self._speech_samples = 0
        self.first_audio_at = None
        self.last_audio_at = None
