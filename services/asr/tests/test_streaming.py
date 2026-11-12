from __future__ import annotations

import asyncio
import contextlib
import json
import sys
import time
import types
import unittest
from unittest import mock

import numpy as np


class FakeWhisperModel:
    def __init__(self, *_args: object, **_kwargs: object) -> None:
        pass


fake_faster_whisper = types.ModuleType("faster_whisper")
fake_faster_whisper.WhisperModel = FakeWhisperModel
_previous_faster_whisper = sys.modules.get("faster_whisper")
sys.modules["faster_whisper"] = fake_faster_whisper
try:
    from app import main  # noqa: E402
finally:
    if _previous_faster_whisper is None:
        sys.modules.pop("faster_whisper", None)
    else:
        sys.modules["faster_whisper"] = _previous_faster_whisper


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

    async def test_stop_runs_after_the_final_then_reports_closed(self) -> None:
        class FakeWebSocket:
            def __init__(self) -> None:
                self.messages: list[dict[str, object]] = []

            async def send_json(self, message: dict[str, object]) -> None:
                self.messages.append(message)

        websocket = FakeWebSocket()
        queue = main.LatestTranscriptionQueue()
        await queue.submit(main.TranscriptionJob("final", np.array([0.1], dtype=np.float32), 2))
        await queue.submit(main.TranscriptionJob("stop", np.array([], dtype=np.float32), 2))

        # Worker harus berhenti sendiri setelah job stop, tanpa dibatalkan.
        await asyncio.wait_for(
            main.transcription_worker(websocket, queue, lambda _audio, _beam: "iya kirim"),
            timeout=1,
        )

        kinds = [item["type"] for item in websocket.messages]
        self.assertEqual(kinds, ["status", "final", "closed"])
        self.assertEqual(websocket.messages[1]["text"], "iya kirim")


class StopQueueTests(unittest.IsolatedAsyncioTestCase):
    async def test_stop_drops_pending_partials_but_keeps_the_final(self) -> None:
        queue = main.LatestTranscriptionQueue()
        audio = np.array([0.1], dtype=np.float32)
        await queue.submit(main.TranscriptionJob("final", audio, 1))
        await queue.submit(main.TranscriptionJob("partial", audio, 2))
        await queue.submit(main.TranscriptionJob("stop", np.array([], dtype=np.float32), 2))

        self.assertEqual((await queue.get()).kind, "final")
        self.assertEqual((await queue.get()).kind, "stop")


class StopEndpointTests(unittest.TestCase):
    @staticmethod
    def _messages_until_closed(ws) -> list[dict[str, object]]:
        messages: list[dict[str, object]] = []
        while not messages or messages[-1].get("type") != "closed":
            messages.append(ws.receive_json())
        return messages

    def test_stop_finalizes_speech_that_never_reached_a_silence_gap(self) -> None:
        from fastapi.testclient import TestClient

        # 2 x 200 ms di atas ambang hening: lebih pendek dari interval partial,
        # dan tidak pernah diikuti jeda hening yang memicu final.
        speech = np.full(3200, 0.1, dtype=np.float32).tobytes()
        with mock.patch.object(main, "transcribe_buffer", return_value="halo, kirim"):
            with TestClient(main.app).websocket_connect("/ws/transcribe") as ws:
                ws.send_bytes(speech)
                ws.send_bytes(speech)
                ws.send_text(json.dumps({"type": "stop"}))
                messages = self._messages_until_closed(ws)

        finals = [item for item in messages if item["type"] == "final"]
        self.assertEqual([item["text"] for item in finals], ["halo, kirim"])
        self.assertEqual(messages[-1], {"type": "closed"})

    def test_stop_without_speech_closes_without_a_final(self) -> None:
        from fastapi.testclient import TestClient

        silence = np.zeros(3200, dtype=np.float32).tobytes()
        with mock.patch.object(main, "transcribe_buffer", return_value="tidak dipakai") as transcribe:
            with TestClient(main.app).websocket_connect("/ws/transcribe") as ws:
                ws.send_bytes(silence)
                ws.send_text(json.dumps({"type": "stop"}))
                messages = self._messages_until_closed(ws)

        self.assertEqual(messages, [{"type": "closed"}])
        transcribe.assert_not_called()


class TranscribeBufferModeTests(unittest.TestCase):
    def test_partial_skips_prompt_and_temperature_retries_while_final_keeps_prompt(self) -> None:
        calls: list[dict[str, object]] = []

        class RecordingModel:
            def transcribe(self, _audio: np.ndarray, **kwargs: object) -> tuple[list[object], object]:
                calls.append(kwargs)
                return ([], None)

        audio = np.zeros(1600, dtype=np.float32)
        with (
            mock.patch.object(main, "partial_model", RecordingModel()),
            mock.patch.object(main, "final_model", RecordingModel()),
        ):
            main.transcribe_buffer(audio, beam_size=1, final=False)
            main.transcribe_buffer(audio, beam_size=5, final=True)

        self.assertIsNone(calls[0]["initial_prompt"])
        self.assertEqual(calls[0]["temperature"], 0.0)
        self.assertFalse(calls[0]["condition_on_previous_text"])
        self.assertIsNotNone(calls[1]["initial_prompt"])
        self.assertNotIn("temperature", calls[1])


if __name__ == "__main__":
    unittest.main()
