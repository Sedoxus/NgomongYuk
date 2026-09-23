"""Pemuatan model Whisper — dimuat sekali, dipakai semua sesi."""

from __future__ import annotations

import logging
import time
from functools import lru_cache

from .config import settings

log = logging.getLogger("asr")


@lru_cache(maxsize=1)
def load_model():
    """Muat faster-whisper. Unduhan pertama bisa beberapa menit."""
    from faster_whisper import WhisperModel

    device = settings.resolved_device()
    compute_type = settings.resolved_compute_type()
    started = time.perf_counter()
    model = WhisperModel(settings.model_size, device=device, compute_type=compute_type)
    log.info(
        "Model %s dimuat (%s/%s) dalam %.1f detik",
        settings.model_size,
        device,
        compute_type,
        time.perf_counter() - started,
    )
    return model
