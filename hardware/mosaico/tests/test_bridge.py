import base64
import struct
import unittest

from bridge import (BEGIN_REPLY, CHUNK_BYTES, PLAY_REPLY, READ_AUDIO, STATUS,
                    WRITE_REPLY, MosaicoVoice, VoiceProtocolError)
from moss_live import INPUT_BYTES, Reply


class VoiceTests(unittest.TestCase):
    def test_speaker_writes_aligned_chunks_before_requesting_playback(self):
        requests = []

        def request(url, path, packet, **kwargs):
            self.assertEqual(url + path, "http://127.0.0.1:4567/v2/devices/board/rpc/raw")
            self.assertEqual((packet["service_id"], packet["method_id"]), (0x4C45, 11))
            requests.append(bytes.fromhex(packet["payload_hex"]))
            return {"payload_base64": ""}

        link = MosaicoVoice("http://127.0.0.1:4567", "board", request)
        pcm = bytes(CHUNK_BYTES + 24)
        link.play(26, Reply("你好", "声音" * 40, pcm))
        self.assertEqual([frame[0] for frame in requests], [BEGIN_REPLY, WRITE_REPLY, WRITE_REPLY, PLAY_REPLY])
        self.assertEqual(struct.unpack_from("<II", requests[0], 1), (26, len(pcm)))
        self.assertEqual(struct.unpack_from("<II", requests[2], 1), (26, CHUNK_BYTES))
        self.assertEqual(requests[1][9:] + requests[2][9:], pcm)
        self.assertEqual(requests[3][5:].decode("utf-8"), "声音" * 12)

    def test_truncated_device_recording_is_rejected(self):
        def request(_url, _path, packet, **_options):
            command = bytes.fromhex(packet["payload_hex"])[0]
            if command == STATUS:
                response = b"\x01" + struct.pack("<II", 3, INPUT_BYTES)
            else:
                self.assertEqual(command, READ_AUDIO)
                response = b"\0\0"
            return {"payload_base64": base64.b64encode(response).decode()}

        link = MosaicoVoice("http://127.0.0.1:4567", "board", request)
        with self.assertRaises(VoiceProtocolError):
            link.download(*link.status())
