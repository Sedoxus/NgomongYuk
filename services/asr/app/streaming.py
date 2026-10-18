from __future__ import annotations

import asyncio
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from time import perf_counter
from typing import Literal

import numpy as np


class AudioAccumulator:
    """Collect PCM chunks without copying the complete utterance per packet."""

    def __init__(self) -> None:
        self._chunks: list[np.ndarray] = []
        self.total_samples = 0

    def append(self, chunk: np.ndarray) -> None:
        if chunk.size == 0:
            return
        self._chunks.append(chunk.copy())
        self.total_samples += len(chunk)

    def snapshot(self, last_samples: int | None = None) -> np.ndarray:
        if not self._chunks:
            return np.array([], dtype=np.float32)

        if last_samples is None or last_samples >= self.total_samples:
            return np.concatenate(self._chunks)

        remaining = last_samples
        tail: list[np.ndarray] = []
        for chunk in reversed(self._chunks):
            if remaining <= 0:
                break
            tail.append(chunk[-remaining:])
            remaining -= len(tail[-1])

        return np.concatenate(list(reversed(tail)))

    def reset(self) -> None:
        self._chunks.clear()
        self.total_samples = 0


#: "stop" adalah penanda dari klien yang menekan tombol berhenti: diproses
#: setelah semua job sebelumnya, lalu worker berhenti.
JobKind = Literal["partial", "final", "stop"]


@dataclass(frozen=True, slots=True)
class TranscriptionJob:
    kind: JobKind
    audio: np.ndarray
    utterance_id: int


class LatestTranscriptionQueue:
    """Keep every final job while coalescing stale pending partial jobs."""

    def __init__(self) -> None:
        self._jobs: deque[TranscriptionJob] = deque()
        self._available = asyncio.Condition()
        self._latest_final_utterance = -1

    async def submit(self, job: TranscriptionJob) -> bool:
        async with self._available:
            if job.kind == "final":
                self._latest_final_utterance = max(
                    self._latest_final_utterance,
                    job.utterance_id,
                )
                self._jobs = deque(
                    pending
                    for pending in self._jobs
                    if not (
                        pending.kind == "partial"
                        and pending.utterance_id == job.utterance_id
                    )
                )
            elif job.kind == "stop":
                # Partial yang belum jalan tidak berguna lagi setelah klien berhenti.
                self._jobs = deque(
                    pending for pending in self._jobs if pending.kind != "partial"
                )
            else:
                if self.is_obsolete(job):
                    return False
                self._jobs = deque(
                    pending for pending in self._jobs if pending.kind != "partial"
                )

            self._jobs.append(job)
            self._available.notify()
            return True

    async def get(self) -> TranscriptionJob:
        async with self._available:
            await self._available.wait_for(lambda: bool(self._jobs))
            return self._jobs.popleft()

    def is_obsolete(self, job: TranscriptionJob) -> bool:
        return job.kind == "partial" and job.utterance_id <= self._latest_final_utterance


async def run_inference(
    transcriber: Callable[[np.ndarray, int], str],
    audio: np.ndarray,
    beam_size: int,
) -> tuple[str, int]:
    started_at = perf_counter()
    text = await asyncio.to_thread(transcriber, audio, beam_size)
    latency_ms = round((perf_counter() - started_at) * 1_000)
    return text, latency_ms
