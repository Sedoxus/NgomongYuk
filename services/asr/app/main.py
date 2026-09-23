from __future__ import annotations

import asyncio
import contextlib
import os
from collections.abc import Callable

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from faster_whisper import WhisperModel

from .streaming import (
    AudioAccumulator,
    LatestTranscriptionQueue,
    TranscriptionJob,
    run_inference,
)


app = FastAPI(
    title="NgomongYuk ASR Service",
    version="0.1.0",
)

CPU_THREADS = int(os.getenv("ASR_CPU_THREADS", "0"))

# Strategi dua model (trade-off latency vs akurasi per tahap):
#  - partial: model kecil & cepat (base) -> preview lebih responsif saat bicara
#  - final  : model lebih akurat (small) -> hasil pasti setelah user berhenti
PARTIAL_MODEL_SIZE = os.getenv("ASR_PARTIAL_MODEL", "base")
FINAL_MODEL_SIZE = os.getenv("ASR_FINAL_MODEL", "small")

partial_model = WhisperModel(
    PARTIAL_MODEL_SIZE, device="cpu", compute_type="int8", cpu_threads=CPU_THREADS
)
final_model = WhisperModel(
    FINAL_MODEL_SIZE, device="cpu", compute_type="int8", cpu_threads=CPU_THREADS
)
model_lock = asyncio.Lock()

SAMPLE_RATE = 16_000
PARTIAL_INTERVAL_SEC = 1.0
PARTIAL_WINDOW_SEC = 3
# Worklet sekarang mengirim batch 200 ms, jadi RMS lebih stabil daripada packet
# 128 sample sebelumnya. Threshold 0.01 mencegah noise ruangan memicu partial.
SILENCE_THRESHOLD = 0.01
SILENCE_DURATION_SEC = 0.7


def should_enqueue_transcription(total_samples: int, has_speech: bool) -> bool:
    return total_samples > 0 and has_speech


def transcribe_buffer(audio: np.ndarray, beam_size: int = 5, *, final: bool = True) -> str:
    # Pilih model sesuai tahap: final=True -> model akurat, final=False -> model cepat.
    model = final_model if final else partial_model
    segments, _ = model.transcribe(
        audio,
        language="id",
        beam_size=beam_size,
        vad_filter=True,
    )
    return "".join(segment.text for segment in segments).strip()


async def transcription_worker(
    websocket: WebSocket,
    jobs: LatestTranscriptionQueue,
    transcriber_override: Callable[[np.ndarray, int], str] | None = None,
) -> None:
    while True:
        job = await jobs.get()
        if jobs.is_obsolete(job):
            continue

        await websocket.send_json({"type": "status", "status": "processing"})
        is_final = job.kind == "final"
        beam_size = 5 if is_final else 1
        if transcriber_override is None:
            # Bungkus transcribe_buffer supaya membawa flag final (pilih model).
            def transcriber(audio: np.ndarray, beam: int, _final: bool = is_final) -> str:
                return transcribe_buffer(audio, beam, final=_final)
        else:
            transcriber = transcriber_override

        async with model_lock:
            text, latency_ms = await run_inference(
                transcriber,
                job.audio,
                beam_size=beam_size,
            )

        if jobs.is_obsolete(job):
            continue

        # Jangan kirim hasil kosong (mis. dari keheningan) supaya UI tidak kedip.
        # Final tetap dikirim walau kosong? Tidak — kalau kosong, lewati saja.
        if not text:
            await websocket.send_json({"type": "status", "status": "idle"})
            continue

        await websocket.send_json(
            {
                "type": job.kind,
                "text": text,
                "latency_ms": latency_ms,
            }
        )


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "asr",
        "partial_model": PARTIAL_MODEL_SIZE,
        "final_model": FINAL_MODEL_SIZE,
    }


@app.websocket("/ws/transcribe")
async def ws_transcribe(websocket: WebSocket) -> None:
    await websocket.accept()

    buffer = AudioAccumulator()
    jobs = LatestTranscriptionQueue()
    worker = asyncio.create_task(transcription_worker(websocket, jobs))
    utterance_id = 0
    samples_since_partial = 0
    silent_samples = 0
    has_speech = False

    try:
        while True:
            data = await websocket.receive_bytes()
            chunk = np.frombuffer(data, dtype=np.float32)
            if chunk.size == 0:
                continue

            buffer.append(chunk)
            samples_since_partial += len(chunk)

            rms = float(np.sqrt(np.mean(chunk**2)))
            is_silent = rms < SILENCE_THRESHOLD
            if is_silent:
                silent_samples += len(chunk)
            else:
                silent_samples = 0
                has_speech = True

            if (
                silent_samples >= SILENCE_DURATION_SEC * SAMPLE_RATE
            ):
                if should_enqueue_transcription(buffer.total_samples, has_speech):
                    await jobs.submit(
                        TranscriptionJob("final", buffer.snapshot(), utterance_id)
                    )
                buffer.reset()
                utterance_id += 1
                samples_since_partial = 0
                silent_samples = 0
                has_speech = False
                continue

            # Partial hanya dipicu saat ADA suara pada chunk terakhir. Kalau
            # user diam, jangan submit job partial (mencegah "memproses" yang
            # muncul-hilang berulang dan transkripsi kosong dari keheningan).
            if (
                not is_silent
                and samples_since_partial >= PARTIAL_INTERVAL_SEC * SAMPLE_RATE
                and should_enqueue_transcription(buffer.total_samples, has_speech)
            ):
                await jobs.submit(
                    TranscriptionJob(
                        "partial",
                        buffer.snapshot(last_samples=PARTIAL_WINDOW_SEC * SAMPLE_RATE),
                        utterance_id,
                    )
                )
                samples_since_partial = 0
    except WebSocketDisconnect:
        pass
    finally:
        worker.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await worker
