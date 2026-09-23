"""Kirim file WAV ke /ws/asr seolah-olah mikrofon, lalu cetak keluarannya.

    python scripts/stream_file.py rekaman.wav
    python scripts/stream_file.py rekaman.wav --url ws://localhost:8001/ws/asr

Dipakai untuk mengukur latensi dan memeriksa perilaku streaming tanpa browser.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import time

import numpy as np
import soundfile as sf
import websockets

SAMPLE_RATE = 16_000


def load_pcm16(path: str) -> bytes:
    audio, rate = sf.read(path, dtype="float32", always_2d=True)
    audio = audio.mean(axis=1)  # ke mono
    if rate != SAMPLE_RATE:  # resample linear sederhana
        n = int(len(audio) * SAMPLE_RATE / rate)
        audio = np.interp(
            np.linspace(0, len(audio) - 1, n), np.arange(len(audio)), audio
        ).astype(np.float32)
    return (np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes()


async def run(path: str, url: str, chunk_ms: int, realtime: bool) -> None:
    pcm = load_pcm16(path)
    step = int(SAMPLE_RATE * chunk_ms / 1000) * 2  # 2 byte per sampel
    duration = len(pcm) / 2 / SAMPLE_RATE
    print(f"{path}: {duration:.1f} detik audio, potongan {chunk_ms} ms")

    async with websockets.connect(url, max_size=None) as ws:
        print("<-", await ws.recv())
        started = time.perf_counter()

        async def receiver() -> None:
            async for raw in ws:
                msg = json.loads(raw)
                t = (time.perf_counter() - started) * 1000
                if msg["type"] == "partial":
                    print(f"  [{t:7.0f} ms] ~ {msg['committed']} | {msg['pending']}")
                elif msg["type"] == "final":
                    print(f"  [{t:7.0f} ms] FINAL: {msg['text']}")
                    print(f"             jeda setelah bicara={msg['tail_latency_ms']} ms | "
                          f"total={msg['total_ms']} ms | decode {msg['decode_count']}x "
                          f"rata-rata {msg['avg_decode_ms']} ms")
                    return

        task = asyncio.create_task(receiver())
        for i in range(0, len(pcm), step):
            await ws.send(pcm[i : i + step])
            if realtime:
                await asyncio.sleep(chunk_ms / 1000)
        await ws.send(json.dumps({"type": "end"}))
        await asyncio.wait_for(task, timeout=120)

    total = time.perf_counter() - started
    print(f"selesai dalam {total:.1f} detik (audio {duration:.1f} detik, "
          f"RTF {total / duration:.2f})")


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("wav")
    p.add_argument("--url", default="ws://localhost:8001/ws/asr")
    p.add_argument("--chunk-ms", type=int, default=100)
    p.add_argument("--no-realtime", action="store_true",
                   help="kirim secepat mungkin, bukan seperti waktu nyata")
    a = p.parse_args()
    asyncio.run(run(a.wav, a.url, a.chunk_ms, not a.no_realtime))
