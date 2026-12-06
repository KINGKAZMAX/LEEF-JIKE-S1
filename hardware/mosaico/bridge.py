"""Relay a touch-triggered ESP-Mosaico voice turn to MOSS over the Mac."""

import argparse
import asyncio
import base64
import contextlib
import getpass
import os
import struct
import sys
import time
from pathlib import Path

from moss_live import INPUT_BYTES, MossError, converse


STATUS, READ_AUDIO, BEGIN_REPLY, WRITE_REPLY, PLAY_REPLY, FAIL_TURN = range(6)
CHUNK_BYTES = 1536


class VoiceProtocolError(Exception):
    pass


class MosaicoVoice:
    def __init__(self, gateway_url, device_id, request):
        self.url = gateway_url
        self.path = f"/v2/devices/{device_id}/rpc/raw"
        self.request = request

    def _call(self, operation, payload=b""):
        result = self.request(
            self.url, self.path,
            {"service_id": 0x4C45, "method_id": 11,
             "payload_hex": (bytes([operation]) + payload).hex(), "deadline_ms": 3500},
            timeout=5,
        )
        return base64.b64decode(result["payload_base64"], validate=True)

    def status(self):
        reply = self._call(STATUS)
        if len(reply) != 9 or reply[0] != 1:
            raise VoiceProtocolError("设备未返回 LEEF USB 语音协议 v1")
        turn, count = struct.unpack_from("<II", reply, 1)
        # Touch/wake turns are a full 5 s; left-key push-to-talk ends on release.
        if (turn, count) != (0, 0) and (not turn or not 0 < count <= INPUT_BYTES or count % 2):
            raise VoiceProtocolError("设备返回了无效的录音长度")
        return turn, count

    def download(self, turn, count):
        fragments = []
        for offset in range(0, count, CHUNK_BYTES):
            data = self._call(READ_AUDIO, struct.pack("<II", turn, offset))
            if len(data) != min(CHUNK_BYTES, count - offset):
                raise VoiceProtocolError("设备返回了不完整的录音片段")
            fragments.append(data)
        return b"".join(fragments)

    def play(self, turn, reply):
        self._call(BEGIN_REPLY, struct.pack("<II", turn, len(reply.pcm)))
        for offset in range(0, len(reply.pcm), CHUNK_BYTES):
            self._call(WRITE_REPLY, struct.pack("<II", turn, offset)
                       + reply.pcm[offset:offset + CHUNK_BYTES])
        label = reply.text.encode("utf-8")[:72].decode("utf-8", errors="ignore").encode("utf-8")
        self._call(PLAY_REPLY, struct.pack("<I", turn) + label)

    def fail(self, turn):
        self._call(FAIL_TURN, struct.pack("<I", turn))


def serve_turn(link, pending, last_turn, converse, errors=()):
    """Answer one pending board recording; return the turn id now handled."""
    turn, count = pending
    if turn and turn != last_turn:
        try:
            reply = converse(link.download(turn, count))
            link.play(turn, reply)
            print(f"第 {turn} 轮：听到「{reply.heard}」→ 回复「{reply.text}」"
                  f"（{len(reply.pcm)} 字节已交给板载扬声器）", flush=True)
        except (MossError, VoiceProtocolError, *errors) as error:
            with contextlib.suppress(VoiceProtocolError, *errors):
                link.fail(turn)
            print(f"此轮语音失败（{error}），可以重新轻点。", file=sys.stderr, flush=True)
    return turn


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, required=True,
                        help="Prepared leef_avatar directory inside the Mosaico workspace")
    parser.add_argument("--device-id")
    parser.add_argument("--endpoint", help="Discovered ESP-Iris USB endpoint")
    parser.add_argument("--gateway-data-dir", type=Path)
    args = parser.parse_args()
    args.project = args.project.resolve()
    tool_root = args.project.parents[1] / "submodule/esp-mosaico-utils/mosaico-tools"
    if not (tool_root / "tools/mosaico_cli/cli.py").is_file():
        parser.error("--project must point to projects/leef_avatar in the prepared workspace")
    sys.path.insert(0, str(tool_root / "tools"))
    from mosaico_cli.errors import MosaicoError
    from mosaico_cli.gateway import ensure_gateway
    from mosaico_cli.runtime import RunContext
    from mosaico_cli.session_runtime import CURRENT_SCOPE, SessionScope, request
    from mosaico_cli.workspace import load_workspace

    api_key = os.environ.pop("MOSS_API_KEY", "").strip()
    if not api_key and sys.stdin.isatty():
        api_key = getpass.getpass("MOSS API Key: ").strip()
    if not api_key:
        parser.error("在本机输入 MOSS API Key，或通过 MOSS_API_KEY 提供")

    args.command = "rpc"
    args.public_command = "LEEF voice bridge"
    scope = SessionScope()
    scope.arguments = args
    token = CURRENT_SCOPE.set(scope)
    try:
        context = RunContext(load_workspace(tool_root), "leef-moss", json_output=True)
        gateway = ensure_gateway(context, None)
        url = gateway.connection_args[1]
        link = MosaicoVoice(url, args.device_id, request)
        pending = link.status()
        print("LEEF 语音已就绪。请轻点设备屏幕中央，说完等待回复。", flush=True)
        last_turn = 0
        ask = lambda pcm: asyncio.run(converse(api_key, pcm))  # noqa: E731
        while True:
            last_turn = serve_turn(link, pending, last_turn, ask, (MosaicoError,))
            time.sleep(0.4)
            pending = link.status()
    except (MosaicoError, VoiceProtocolError, ValueError) as error:
        print(f"LEEF USB 语音连接失败（{type(error).__name__}）：{error}", file=sys.stderr)
        return 1
    except KeyboardInterrupt:
        return 0
    finally:
        scope.close()
        CURRENT_SCOPE.reset(token)


if __name__ == "__main__":
    raise SystemExit(main())
