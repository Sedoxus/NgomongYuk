from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest

ASR_ROOT = Path(__file__).resolve().parents[1]
if str(ASR_ROOT) not in sys.path:
    sys.path.insert(0, str(ASR_ROOT))

from scripts.eval_asr import add_white_noise, compute_wer, has_speech, normalize_text


class _StubVad:
    """Stub VAD deterministik untuk menguji logika has_speech tanpa model ONNX."""

    def __init__(self, probs: list[float]) -> None:
        self._probs = probs
        self._idx = 0
        self.reset_called = False

    def reset(self) -> None:
        self.reset_called = True
        self._idx = 0

    def speech_probability(self, _chunk: np.ndarray) -> float:
        prob = self._probs[self._idx] if self._idx < len(self._probs) else 0.0
        self._idx += 1
        return prob


def test_normalize_text() -> None:
    assert normalize_text("Pesan 2 Ayam Crispy, pedas!") == "pesan dua ayam crispy pedas"


def test_compute_wer() -> None:
    assert compute_wer("dua ayam crispy!", "Dua Ayam Crispy") == (0, 3)
    assert compute_wer("dua ayam crispy", "dua ayam kristi") == (1, 3)
    assert compute_wer("ayam crispy pedas", "ayam crispy") == (1, 3)
    assert compute_wer("iya kirim", "iya kirim ya") == (1, 2)


def test_add_white_noise() -> None:
    t = np.linspace(0, 1.0, 16_000, endpoint=False, dtype=np.float32)
    sine = 0.25 * np.sin(2.0 * np.pi * 440.0 * t).astype(np.float32)

    noisy = add_white_noise(sine, snr_db=10.0, seed=42)
    assert noisy.dtype == np.float32
    assert np.max(np.abs(noisy)) <= 1.0

    noise_only = noisy - sine
    measured_snr = 10.0 * np.log10(np.mean(sine**2) / np.mean(noise_only**2))
    assert measured_snr == pytest.approx(10.0, abs=0.4)


def test_has_speech() -> None:
    audio = np.zeros(3_200 * 3, dtype=np.float32)

    vad_ok = _StubVad([0.7, 0.2, 0.1])
    assert has_speech(audio, vad_ok) is True
    assert vad_ok.reset_called is True

    vad_quiet = _StubVad([0.2, 0.1, 0.1])
    assert has_speech(audio, vad_quiet) is False
