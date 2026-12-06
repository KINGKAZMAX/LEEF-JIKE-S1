import asyncio
import json
import unittest
from unittest.mock import patch

import moss_live


class FakeSession:
    def __init__(self, reply_status="completed"):
        self.events = asyncio.Queue()
        self.sent = []
        self.reply_status = reply_status
        self.events.put_nowait(self.event("session_attached"))
        self.events.put_nowait(self.event(
            "media.configured", output_audio={"format": "pcm16", "sample_rate": 24000},
        ))

    @staticmethod
    def event(action, **data):
        return json.dumps({"action": action, "data": data})

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_error):
        return False

    async def send(self, frame):
        self.sent.append(frame)
        if isinstance(frame, bytes) and frame.strip(b"\0"):
            self.events.put_nowait(self.event("input.transcript.done", text="你好"))
            self.events.put_nowait(self.event("output.transcript.done", text="你好，我是 LEEF"))
            self.events.put_nowait(b"\x17\x00" * 12)
            self.events.put_nowait(self.event("response.ended", status=self.reply_status))
        if isinstance(frame, str) and json.loads(frame)["action"] == "session.close":
            self.events.put_nowait(self.event("session.closed"))

    async def recv(self):
        return await self.events.get()


class MossLiveTests(unittest.IsolatedAsyncioTestCase):
    async def test_forwards_board_pcm_and_reads_speaker_pcm(self):
        session = FakeSession()
        with patch.object(moss_live, "connect", return_value=session) as dial:
            reply = await moss_live.converse("test-token", b"\x08\x00" * 640)
        self.assertEqual(dial.call_args.kwargs["additional_headers"], {
            "Authorization": "Bearer test-token",
        })
        self.assertEqual((reply.heard, reply.text, len(reply.pcm)), ("你好", "你好，我是 LEEF", 24))
        actions = [json.loads(frame)["action"] for frame in session.sent if isinstance(frame, str)]
        self.assertEqual(actions, ["attach_session", "media.configure", "mic_state", "session.close"])

    async def test_aborted_reply_is_not_sent_to_speaker(self):
        session = FakeSession("aborted")
        with patch.object(moss_live, "connect", return_value=session):
            with self.assertRaises(moss_live.MossError):
                await moss_live.converse("test-token", b"\x08\x00" * 640)
        self.assertEqual(json.loads(session.sent[-1])["action"], "session.close")


if __name__ == "__main__":
    unittest.main()
