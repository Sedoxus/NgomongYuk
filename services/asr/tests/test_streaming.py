from __future__ import annotations

import asyncio
import contextlib
import sys
import time
import types
import unittest

import numpy as np


class FakeWhisperModel:
    def __init__(self, *_args: object, **_kwargs: object) -> None:
        pass


fake_faster_whisper = types.ModuleType("faster_whisper")
fake_faster_whisper.WhisperModel = FakeWhisperModel
sys.modules["faster_whisper"] = fake_faster_whisper

from app import main  # noqa: E402


class AudioAccumulatorTests(unittest.TestCase):
    def test_snapshot_returns_only_the_requested_recent_samples(self) -> None:
        self.assertTrue(hasattr(main, "AudioAccumulator"))
        accumulator = main.AudioAccumulator()
        accumulator.append(np.array([1, 2, 3], dtype=np.float32))
        accumulator.append(np.array([4, 5], dtype=np.float32))

        np.testing.assert_array_equal(
            accumulator.snapshot(last_samples=3),
            np.array([3, 4, 5], dtype=np.float32),
        )

    def test_reset_starts_a_fresh_utterance(self) -> None:
        self.assertTrue(hasattr(main, "AudioAccumulator"))
        accumulator = main.AudioAccumulator()
        accumulator.append(np.array([1, 2], dtype=np.float32))

        accumulator.reset()

        self.assertEqual(accumulator.total_samples, 0)
        np.testing.assert_array_equal(accumulator.snapshot(), np.array([], dtype=np.float32))


class SpeechGateTests(unittest.TestCase):
    def test_silence_does_not_create_a_transcription_job(self) -> None:
        self.assertTrue(hasattr(main, "should_enqueue_transcription"))

        self.assertFalse(main.should_enqueue_transcription(11_200, has_speech=False))
        self.assertTrue(main.should_enqueue_transcription(11_200, has_speech=True))
        self.assertFalse(main.should_enqueue_transcription(0, has_speech=True))


class LatestTranscriptionQueueTests(unittest.IsolatedAsyncioTestCase):
    async def test_new_partial_replaces_a_stale_pending_partial(self) -> None:
        self.assertTrue(hasattr(main, "LatestTranscriptionQueue"))
        queue = main.LatestTranscriptionQueue()
        first = main.TranscriptionJob("partial", np.array([1], dtype=np.float32), 1)
        latest = main.TranscriptionJob("partial", np.array([2], dtype=np.float32), 1)

        await queue.submit(first)
        await queue.submit(latest)

        job = await queue.get()
        np.testing.assert_array_equal(job.audio, np.array([2], dtype=np.float32))

    async def test_final_marks_an_in_flight_partial_as_obsolete(self) -> None:
        self.assertTrue(hasattr(main, "LatestTranscriptionQueue"))
        queue = main.LatestTranscriptionQueue()
        partial = main.TranscriptionJob("partial", np.array([1], dtype=np.float32), 3)
        final = main.TranscriptionJob("final", np.array([1, 2], dtype=np.float32), 3)

        await queue.submit(final)

        self.assertTrue(queue.is_obsolete(partial))


class RunInferenceTests(unittest.IsolatedAsyncioTestCase):
    async def test_blocking_transcriber_does_not_block_the_event_loop(self) -> None:
        self.assertTrue(hasattr(main, "run_inference"))
        event_order: list[str] = []

        def blocking_transcriber(_audio: np.ndarray, _beam_size: int) -> str:
            event_order.append("inference-start")
            time.sleep(0.08)
            event_order.append("inference-end")
            return "nasi goreng"

        async def heartbeat() -> None:
            await asyncio.sleep(0.01)
            event_order.append("heartbeat")

        inference_result, _ = await asyncio.gather(
            main.run_inference(
                blocking_transcriber,
                np.array([0.1], dtype=np.float32),
                beam_size=1,
            ),
            heartbeat(),
        )
        text, _latency_ms = inference_result

        self.assertEqual(text, "nasi goreng")
        self.assertEqual(
            event_order,
            ["inference-start", "heartbeat", "inference-end"],
        )


class TranscriptionWorkerTests(unittest.IsolatedAsyncioTestCase):
    async def test_worker_reports_processing_then_partial_result(self) -> None:
        self.assertTrue(hasattr(main, "transcription_worker"))
        result_sent = asyncio.Event()

        class FakeWebSocket:
            def __init__(self) -> None:
                self.messages: list[dict[str, object]] = []

            async def send_json(self, message: dict[str, object]) -> None:
                self.messages.append(message)
                if message.get("type") == "partial":
                    result_sent.set()

        def transcriber(_audio: np.ndarray, _beam_size: int) -> str:
            return "dua ayam goreng"

        websocket = FakeWebSocket()
        queue = main.LatestTranscriptionQueue()
        await queue.submit(
            main.TranscriptionJob(
                "partial",
                np.array([0.1], dtype=np.float32),
                1,
            )
        )

        worker = asyncio.create_task(
            main.transcription_worker(websocket, queue, transcriber)
        )
        await asyncio.wait_for(result_sent.wait(), timeout=1)
        worker.cancel()
        with contextlib.suppress(asyncio.CancelledError):
            await worker

        self.assertEqual(
            websocket.messages[0],
            {"type": "status", "status": "processing"},
        )
        self.assertEqual(websocket.messages[1]["type"], "partial")
        self.assertEqual(websocket.messages[1]["text"], "dua ayam goreng")
        self.assertIn("latency_ms", websocket.messages[1])

    async def test_final_events_carry_distinct_utterance_turn_ids(self) -> None:
        finals_sent = asyncio.Event()

        class FakeWebSocket:
            def __init__(self) -> None:
                self.messages: list[dict[str, object]] = []

            async def send_json(self, message: dict[str, object]) -> None:
                self.messages.append(message)
                if len([item for item in self.messages if item.get("type") == "final"]) == 2:
                    finals_sent.set()

        websocket = FakeWebSocket()
        queue = main.LatestTranscriptionQueue()
        await queue.submit(main.TranscriptionJob("final", np.array([0.1], dtype=np.float32), 4))
        await queue.submit(main.TranscriptionJob("final", np.array([0.2], dtype=np.float32), 5))
        worker = asyncio.create_task(
            main.transcription_worker(websocket, queue, lambda _audio, _beam: "dua ayam crispy")
        )
        try:
            await asyncio.wait_for(finals_sent.wait(), timeout=1)
        finally:
            worker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await worker

        finals = [item for item in websocket.messages if item.get("type") == "final"]
        self.assertEqual([item["turn_id"] for item in finals], ["4", "5"])
        self.assertEqual(finals[0]["committed"], "dua ayam crispy")
        self.assertEqual(finals[0]["pending"], "")


if __name__ == "__main__":
    unittest.main()
