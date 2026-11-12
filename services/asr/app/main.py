from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os
from collections.abc import Callable

import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from faster_whisper import WhisperModel

from .cuda import register_cuda_libraries
from .quality import TranscriptStabilizer, initial_prompt, is_hallucination
from .streaming import (
    AudioAccumulator,
    LatestTranscriptionQueue,
    TranscriptionJob,
    run_inference,
)
from .vad import StreamingSileroVad, load_silero_onnx_session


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

# Bawaan tetap CPU/int8 supaya jalan di mesin mana pun; set ASR_DEVICE=cuda
# untuk memakai GPU (jauh lebih cepat, terutama untuk model final).
DEVICE = os.getenv("ASR_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("ASR_COMPUTE_TYPE", "float16" if DEVICE == "cuda" else "int8")

if DEVICE == "cuda" and not register_cuda_libraries():
    # Lebih baik jalan lebih lambat di CPU daripada mati diam-diam saat
    # inferensi pertama.
    logging.getLogger("asr").warning(
        "Pustaka CUDA ctranslate2 tidak ditemukan; memakai CPU. "
        "Pasang PyTorch versi CUDA, atau biarkan ASR_DEVICE kosong."
    )
    DEVICE, COMPUTE_TYPE = "cpu", "int8"


def _load(size: str) -> WhisperModel:
    """Muat model; turun ke CPU kalau GPU-nya menolak."""
    global DEVICE, COMPUTE_TYPE
    try:
        return WhisperModel(
            size, device=DEVICE, compute_type=COMPUTE_TYPE, cpu_threads=CPU_THREADS
        )
    except Exception:  # noqa: BLE001 - driver/DLL bermasalah
        if DEVICE == "cpu":
            raise
        logging.getLogger("asr").exception("Gagal memuat %s di GPU; memakai CPU", size)
        DEVICE, COMPUTE_TYPE = "cpu", "int8"
        return WhisperModel(size, device="cpu", compute_type="int8", cpu_threads=CPU_THREADS)


partial_model = _load(PARTIAL_MODEL_SIZE)
final_model = _load(FINAL_MODEL_SIZE)
model_lock = asyncio.Lock()

SAMPLE_RATE = 16_000
PARTIAL_INTERVAL_SEC = 0.6
PARTIAL_WINDOW_SEC = 3
# Fallback RMS bila ASR_VAD_MODE=rms atau ONNX Silero tidak tersedia.
SILENCE_THRESHOLD = 0.01
VAD_MODE = os.getenv("ASR_VAD_MODE", "silero").strip().lower()
VAD_THRESHOLD = float(os.getenv("ASR_VAD_THRESHOLD", "0.5"))
VAD_EXIT_THRESHOLD = float(os.getenv("ASR_VAD_EXIT_THRESHOLD", "0.35"))
MIN_SPEECH_MS = int(os.getenv("ASR_MIN_SPEECH_MS", "200"))
SILENCE_MS = int(os.getenv("ASR_SILENCE_MS", "700"))
SILENCE_DURATION_SEC = SILENCE_MS / 1_000
MAX_UTTERANCE_SEC = float(os.getenv("ASR_MAX_UTTERANCE_SEC", "15.0"))
#: Segmen dengan no_speech_prob di atas ini dibuang sebelum dipakai.
NO_SPEECH_THRESHOLD = float(os.getenv("ASR_NO_SPEECH_THRESHOLD", "0.5"))
#: Batas tunggu server memproses ucapan terakhir setelah klien menekan berhenti.
#: Final di CPU bisa 2–4 detik, ditambah antrean partial yang sedang berjalan.
#: Harus lebih pendek dari batas tunggu browser supaya server selesai lebih dulu.
STOP_FLUSH_TIMEOUT_SEC = 8.0

silero_session = load_silero_onnx_session() if VAD_MODE == "silero" else None
if VAD_MODE == "silero" and silero_session is None:
    logging.getLogger("asr").warning(
        "Model Silero VAD tidak tersedia; memakai fallback VAD berbasis RMS."
    )


def create_vad() -> StreamingSileroVad:
    return StreamingSileroVad(silero_session, rms_threshold=SILENCE_THRESHOLD)


def is_stop_message(text: str) -> bool:
    """True untuk pesan kontrol {"type": "stop"} dari klien."""
    try:
        payload = json.loads(text)
    except ValueError:
        return False
    return isinstance(payload, dict) and payload.get("type") == "stop"


def should_enqueue_transcription(total_samples: int, has_speech: bool) -> bool:
    return total_samples > 0 and has_speech


def transcribe_buffer(audio: np.ndarray, beam_size: int = 5, *, final: bool = True) -> str:
    # Pilih model sesuai tahap: final=True -> model akurat, final=False -> model cepat.
    model = final_model if final else partial_model
    extra_kwargs: dict[str, object] = {}
    if not final:
        # Partial hanya untuk pratinjau cepat: cegah temperature retry loop
        # (bisa 10+ detik di CPU) dan lewati prompt menu supaya respons <0.5 dtk.
        extra_kwargs["temperature"] = 0.0
        extra_kwargs["condition_on_previous_text"] = False
    segments, _ = model.transcribe(
        audio,
        language="id",
        beam_size=beam_size,
        # Bila Silero VAD sudah menyaring di depan saat streaming, hindari
        # menjalankan Silero VAD dua kali di dalam faster-whisper.
        vad_filter=silero_session is None,
        # Sebut kosakata menu lebih dulu saat final: tanpa ini nama produk
        # ditulis sekenanya karena jarang muncul di data latih Whisper.
        initial_prompt=initial_prompt() if final else None,
        no_speech_threshold=NO_SPEECH_THRESHOLD,
        **extra_kwargs,
    )
    kept: list[str] = []
    for segment in segments:
        # Penilaian model sendiri bahwa potongan ini kemungkinan bukan ucapan.
        if getattr(segment, "no_speech_prob", 0.0) > NO_SPEECH_THRESHOLD:
            continue
        text = segment.text.strip()
        # Diberi audio hening, Whisper mengisinya dengan frasa dari subtitle
        # YouTube di data latihnya — dalam bahasa Indonesia hampir selalu
        # "Terima kasih".
        if is_hallucination(text):
            continue
        kept.append(text)
    return " ".join(kept).strip()


async def transcription_worker(
    websocket: WebSocket,
    jobs: LatestTranscriptionQueue,
    transcriber_override: Callable[[np.ndarray, int], str] | None = None,
) -> None:
    stabilizer = TranscriptStabilizer()
    while True:
        job = await jobs.get()
        if job.kind == "stop":
            # Semua job sebelum ini sudah diproses, termasuk final dari ucapan
            # terakhir. Beri tahu klien bahwa koneksi boleh ditutup.
            await websocket.send_json({"type": "closed"})
            return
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

        try:
            async with model_lock:
                text, latency_ms = await run_inference(
                    transcriber,
                    job.audio,
                    beam_size=beam_size,
                )
        except Exception as err:  # noqa: BLE001
            # Tanpa ini worker mati diam-diam dan layar menunggu selamanya.
            logging.getLogger("asr").exception("Transkripsi gagal")
            await websocket.send_json(
                {"type": "error", "message": f"Transkripsi gagal: {err}"}
            )
            await websocket.send_json({"type": "status", "status": "idle"})
            continue

        if jobs.is_obsolete(job):
            continue

        # Jangan kirim hasil kosong (mis. dari keheningan) supaya UI tidak kedip.
        # Final tetap dikirim walau kosong? Tidak — kalau kosong, lewati saja.
        if not text:
            await websocket.send_json({"type": "status", "status": "idle"})
            continue

        # LocalAgreement-2: sebuah kata dianggap final setelah dua transkripsi
        # berturut-turut sepakat. Tanpa ini layar menulis ulang dirinya sendiri
        # selama pelanggan masih bicara.
        if is_final:
            committed, pending = text, ""
            stabilizer.reset()
        else:
            committed, pending = stabilizer.update(text, job.utterance_id)

        await websocket.send_json(
            {
                "type": job.kind,
                "text": text,
                "committed": committed,
                "pending": pending,
                "latency_ms": latency_ms,
                "turn_id": str(job.utterance_id),
            }
        )


@app.get("/health")
async def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "asr",
        "partial_model": PARTIAL_MODEL_SIZE,
        "final_model": FINAL_MODEL_SIZE,
        "vad": "silero" if silero_session is not None else "rms",
    }


@app.websocket("/ws/transcribe")
async def ws_transcribe(websocket: WebSocket) -> None:
    await websocket.accept()

    buffer = AudioAccumulator()
    vad = create_vad()
    jobs = LatestTranscriptionQueue()
    worker = asyncio.create_task(transcription_worker(websocket, jobs))
    utterance_id = 0
    samples_since_partial = 0
    silent_samples = 0
    speech_samples = 0
    has_speech = False
    min_speech_samples = int((MIN_SPEECH_MS / 1_000) * SAMPLE_RATE)
    max_utterance_samples = int(MAX_UTTERANCE_SEC * SAMPLE_RATE)

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                raise WebSocketDisconnect(message.get("code", 1000))
            if message.get("text") is not None:
                if is_stop_message(message["text"]):
                    break
                continue
            chunk = np.frombuffer(message.get("bytes") or b"", dtype=np.float32)
            if chunk.size == 0:
                continue

            buffer.append(chunk)
            samples_since_partial += len(chunk)

            speech_prob = vad.speech_probability(chunk)
            threshold = VAD_EXIT_THRESHOLD if has_speech else VAD_THRESHOLD
            is_silent = speech_prob < threshold
            if is_silent:
                silent_samples += len(chunk)
                if not has_speech:
                    speech_samples = 0
            else:
                silent_samples = 0
                speech_samples += len(chunk)
                if speech_samples >= min_speech_samples:
                    has_speech = True

            reached_silence = silent_samples >= SILENCE_DURATION_SEC * SAMPLE_RATE
            reached_max_duration = has_speech and buffer.total_samples >= max_utterance_samples
            if reached_silence or reached_max_duration:
                if should_enqueue_transcription(buffer.total_samples, has_speech):
                    await jobs.submit(
                        TranscriptionJob("final", buffer.snapshot(), utterance_id)
                    )
                buffer.reset()
                vad.reset()
                utterance_id += 1
                samples_since_partial = 0
                silent_samples = 0
                speech_samples = 0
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

        # Klien menekan tombol berhenti. Audio yang sudah masuk tetap diproses
        # walau belum ada jeda hening; audio sesudahnya tidak diterima lagi.
        if should_enqueue_transcription(buffer.total_samples, has_speech):
            await jobs.submit(TranscriptionJob("final", buffer.snapshot(), utterance_id))
        await jobs.submit(
            TranscriptionJob("stop", np.array([], dtype=np.float32), utterance_id)
        )
        await asyncio.wait({worker}, timeout=STOP_FLUSH_TIMEOUT_SEC)
        with contextlib.suppress(RuntimeError, WebSocketDisconnect):
            await websocket.close()
    except WebSocketDisconnect:
        pass
    finally:
        worker.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await worker
