"""Service ASR: transkripsi streaming untuk titik pemesanan drive-thru.

Audio dikirim browser langsung ke sini lewat WebSocket (tidak lewat NestJS),
supaya tidak ada hop tambahan yang menambah latensi.

Protokol `/ws/asr`:
  klien -> server : frame biner PCM16 little-endian, mono, 16 kHz
                    atau pesan teks JSON {"type": "end"} / {"type": "reset"}
  server -> klien : {"type":"ready", ...}
                    {"type":"partial","committed":...,"pending":...,"text":...}
                    {"type":"final","text":...,"latency_ms":...}
"""

from __future__ import annotations

import json
import logging

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect

from .config import SAMPLE_RATE, settings
from .model import load_model
from .streaming import StreamingSession

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("asr")

app = FastAPI(title="NgomongYuk ASR Service", version="0.2.0")


@app.get("/health")
async def health() -> dict:
    return {
        "status": "ok",
        "service": "asr",
        "model": settings.model_size,
        "device": settings.resolved_device(),
        "compute_type": settings.resolved_compute_type(),
        "language": settings.language,
        "sample_rate": SAMPLE_RATE,
        "menu_terms": len(settings.menu_terms),
    }


@app.on_event("startup")
async def warmup() -> None:
    """Muat model saat start, bukan saat pelanggan pertama bicara."""
    try:
        load_model()
    except Exception:  # noqa: BLE001 - service tetap hidup, /health tetap jawab
        log.exception("Gagal memuat model saat startup")


def _to_float32(payload: bytes) -> np.ndarray:
    """PCM16 little-endian -> float32 dalam rentang [-1, 1]."""
    return np.frombuffer(payload, dtype="<i2").astype(np.float32) / 32768.0


@app.websocket("/ws/asr")
async def ws_asr(websocket: WebSocket) -> None:
    await websocket.accept()
    session = StreamingSession(load_model(), settings)
    await websocket.send_json(
        {
            "type": "ready",
            "sample_rate": SAMPLE_RATE,
            "format": "pcm_s16le_mono",
            "model": settings.model_size,
        }
    )

    try:
        while True:
            message = await websocket.receive()

            if "bytes" in message and message["bytes"] is not None:
                session.add_audio(_to_float32(message["bytes"]))

                if session.is_utterance_end:
                    await websocket.send_json(session.finalize())
                    continue

                update = session.decode()
                if update is not None:
                    await websocket.send_json(update)

            elif "text" in message and message["text"] is not None:
                command = json.loads(message["text"]).get("type")
                if command == "end":
                    await websocket.send_json(session.finalize())
                elif command == "reset":
                    session.reset()
                    await websocket.send_json({"type": "reset"})

    except WebSocketDisconnect:
        pass
    except Exception:  # noqa: BLE001
        log.exception("Sesi ASR berhenti karena kesalahan")
        await websocket.close(code=1011)
