"""Tes sederhana untuk StreamingSileroVad (framing 512, fallback RMS, dan ONNX asli)."""

from __future__ import annotations

import numpy as np

from app.vad import StreamingSileroVad, load_silero_onnx_session


def test_fallback_rms_membedakan_diam_dan_suara() -> None:
    vad = StreamingSileroVad(session=None, rms_threshold=0.01)

    assert vad.speech_probability(np.zeros(3200, dtype=np.float32)) == 0.0
    assert vad.speech_probability(np.full(3200, 0.1, dtype=np.float32)) == 1.0


def test_silero_onnx_asli_menolak_hening_dan_noise_stasioner() -> None:
    session = load_silero_onnx_session()
    assert session is not None

    vad = StreamingSileroVad(session)
    chunk_diam = np.zeros(3200, dtype=np.float32)
    assert vad.speech_probability(chunk_diam) < 0.2

    # Noise acak RMS 0.03 (yang dulu lolos threshold RMS 0.01) harus ditolak Silero.
    vad.reset()
    rng = np.random.default_rng(42)
    chunk_noise = rng.normal(0.0, 0.03, size=3200).astype(np.float32)
    assert vad.speech_probability(chunk_noise) < 0.35


def test_residual_buffer_tidak_error_untuk_chunk_3200_sample() -> None:
    session = load_silero_onnx_session()
    assert session is not None

    vad = StreamingSileroVad(session)
    chunk = np.zeros(3200, dtype=np.float32)
    for _ in range(5):
        prob = vad.speech_probability(chunk)
        assert 0.0 <= prob <= 1.0
