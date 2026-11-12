"""Wrapper streaming sederhana untuk Silero VAD v6 (ONNX) bawaan faster-whisper."""

from __future__ import annotations

import numpy as np

VAD_WINDOW_SAMPLES = 512  # Silero v6 wajib kelipatan 512 sample (32 ms @ 16 kHz)
VAD_CONTEXT_SAMPLES = 64


def load_silero_onnx_session() -> object | None:
    """Ambil ONNX session Silero VAD dari `faster_whisper` bila tersedia."""
    try:
        from faster_whisper.vad import get_vad_model
    except ImportError:
        return None
    return getattr(get_vad_model(), "session", None)


class StreamingSileroVad:
    """Penghitung probabilitas suara manusia (0.0–1.0) per chunk WebSocket.

    Jika `session` tidak tersedia (mis. saat unit test mock), otomatis memakai
    fallback RMS sederhana agar endpoint tetap bisa diuji.
    """

    def __init__(self, session: object | None, *, rms_threshold: float = 0.01) -> None:
        self._session = session
        self._rms_threshold = rms_threshold
        self._residual = np.empty(0, dtype=np.float32)
        self._h = np.zeros((1, 1, 128), dtype=np.float32)
        self._c = np.zeros((1, 1, 128), dtype=np.float32)
        self._context = np.zeros((1, VAD_CONTEXT_SAMPLES), dtype=np.float32)

    def speech_probability(self, chunk: np.ndarray) -> float:
        """Kembalikan probabilitas tertinggi adanya ucapan pada chunk ini."""
        if chunk.size == 0:
            return 0.0

        if self._session is None:
            rms = float(np.sqrt(np.mean(chunk**2)))
            return 1.0 if rms >= self._rms_threshold else 0.0

        audio = chunk.astype(np.float32, copy=False)
        combined = audio if self._residual.size == 0 else np.concatenate([self._residual, audio])
        num_frames = combined.size // VAD_WINDOW_SAMPLES
        if num_frames == 0:
            self._residual = combined.copy()
            return 0.0

        usable = num_frames * VAD_WINDOW_SAMPLES
        frames = combined[:usable].reshape(num_frames, VAD_WINDOW_SAMPLES)
        self._residual = combined[usable:].copy()

        contexts = (
            self._context
            if num_frames == 1
            else np.vstack([self._context, frames[:-1, -VAD_CONTEXT_SAMPLES:]])
        )
        batch = np.hstack([contexts, frames]).astype(np.float32, copy=False)
        probs, self._h, self._c = self._session.run(  # type: ignore[attr-defined]
            None, {"input": batch, "h": self._h, "c": self._c}
        )
        self._context = frames[-1:, -VAD_CONTEXT_SAMPLES:].copy()
        return float(np.max(probs))

    def reset(self) -> None:
        """Reset memori Silero tiap selesai 1 kalimat."""
        self._residual = np.empty(0, dtype=np.float32)
        self._h.fill(0.0)
        self._c.fill(0.0)
        self._context.fill(0.0)
