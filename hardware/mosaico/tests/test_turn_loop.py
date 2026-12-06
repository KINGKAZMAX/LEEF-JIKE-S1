"""End-to-end turn test against a fake board that mirrors firmware/moss_usb.c."""

import base64
import struct
import unittest

from bridge import (BEGIN_REPLY, CHUNK_BYTES, FAIL_TURN, PLAY_REPLY, READ_AUDIO, STATUS,
                    WRITE_REPLY, MosaicoVoice, VoiceProtocolError, serve_turn)
from moss_live import INPUT_BYTES, MossError, Reply


class FakeBoard:
    """Minimal model of the device-side voice RPC state machine."""

    def __init__(self, turn=7, length=INPUT_BYTES):
        self.turn = turn
        self.capture = (bytes(range(256)) * (length // 256 + 1))[:length]
        self.reply = None
        self.written = 0
        self.played = None
        self.failed = False

    def request(self, _url, _path, packet, **_options):
        data = bytes.fromhex(packet["payload_hex"])
        op = data[0]
        if op == STATUS:
            out = b"\x01" + struct.pack("<II", self.turn, len(self.capture) if self.capture else 0)
        else:
            assert struct.unpack_from("<I", data, 1)[0] == self.turn, "wrong turn id"
            out = b""
            if op == READ_AUDIO:
                offset = struct.unpack_from("<I", data, 5)[0]
                out = self.capture[offset:offset + CHUNK_BYTES]
            elif op == BEGIN_REPLY:
                self.reply = bytearray(struct.unpack_from("<I", data, 5)[0])
            elif op == WRITE_REPLY:
                offset = struct.unpack_from("<I", data, 5)[0]
                assert offset == self.written, "out-of-order write"
                chunk = data[9:]
                self.reply[offset:offset + len(chunk)] = chunk
                self.written += len(chunk)
            elif op == PLAY_REPLY:
                assert self.written == len(self.reply), "play before full reply"
                self.played = (bytes(self.reply), data[5:].decode("utf-8"))
                self.capture = None
            elif op == FAIL_TURN:
                self.failed = True
                self.capture = None
        return {"payload_base64": base64.b64encode(out).decode()}


class TurnLoopTests(unittest.TestCase):
    def test_full_turn_reaches_speaker_with_caption(self):
        board = FakeBoard()
        link = MosaicoVoice("http://gw", "board", board.request)
        heard = []

        def converse(pcm):
            heard.append(pcm)
            return Reply("你好", "我是小默", b"\x01\x02" * 4000)

        recorded = board.capture
        last = serve_turn(link, link.status(), 0, converse)
        self.assertEqual(last, 7)
        self.assertEqual(heard, [recorded])
        self.assertEqual(board.played, (b"\x01\x02" * 4000, "我是小默"))
        self.assertFalse(board.failed)

    def test_push_to_talk_short_recording_is_forwarded_whole(self):
        board = FakeBoard(turn=9, length=16000 * 2 * 12 // 10)  # 1.2 s left-key hold
        link = MosaicoVoice("http://gw", "board", board.request)
        recorded, heard = board.capture, []
        serve_turn(link, link.status(), 0,
                   lambda pcm: heard.append(pcm) or Reply("在吗", "在的", b"\0\0" * 10))
        self.assertEqual(heard, [recorded])
        self.assertEqual(board.played, (b"\0\0" * 10, "在的"))

    def test_odd_or_oversized_length_is_rejected(self):
        for length in (INPUT_BYTES + 2, 3001):
            board = FakeBoard(length=length)
            link = MosaicoVoice("http://gw", "board", board.request)
            with self.assertRaises(VoiceProtocolError):
                link.status()

    def test_same_turn_is_not_replayed(self):
        board = FakeBoard()
        link = MosaicoVoice("http://gw", "board", board.request)
        calls = []
        serve_turn(link, link.status(), 7, lambda pcm: calls.append(pcm))
        self.assertEqual(calls, [])

    def test_moss_failure_tells_board(self):
        board = FakeBoard()
        link = MosaicoVoice("http://gw", "board", board.request)

        def converse(_pcm):
            raise MossError("boom")

        last = serve_turn(link, link.status(), 0, converse)
        self.assertEqual(last, 7)
        self.assertTrue(board.failed)
        self.assertIsNone(board.played)


if __name__ == "__main__":
    unittest.main()
