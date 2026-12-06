"""One recorded turn through the MOSS Live WebSocket API."""

import asyncio
import contextlib
import json
from dataclasses import dataclass

from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus, WebSocketException


URL = "wss://api.mosi.cn/v1/realtime?model=moss-live-1.0"
INPUT_BYTES = 16000 * 2 * 5
OUTPUT_BYTES = 24000 * 2 * 20
FRAME_BYTES = 1280
SILENCE = bytes(FRAME_BYTES)


class MossError(Exception):
    pass


@dataclass(frozen=True)
class Reply:
    heard: str
    text: str
    pcm: bytes


async def _send(socket, action, **fields):
    await socket.send(json.dumps({"action": action, **fields}))


def _event(message):
    event = json.loads(message)
    action, data = event["action"], event.get("data") or {}
    if action == "error":
        raise MossError(f"MOSS 错误 {data.get('code', 'unknown')}")
    return action, data


async def _wait_for(socket, expected, seconds=10):
    async with asyncio.timeout(seconds):
        while True:
            frame = await socket.recv()
            if isinstance(frame, str):
                action, data = _event(frame)
                if action == expected:
                    return data


async def _send_input(socket, pcm):
    for offset in range(0, len(pcm), FRAME_BYTES):
        await socket.send(pcm[offset:offset + FRAME_BYTES])
        await asyncio.sleep(0.04)
    while True:
        await socket.send(SILENCE)
        await asyncio.sleep(0.04)


async def _receive_turn(socket):
    heard = text = ""
    audio = bytearray()
    while True:
        frame = await socket.recv()
        if isinstance(frame, bytes):
            if len(frame) % 2 or len(audio) + len(frame) > OUTPUT_BYTES:
                raise MossError("MOSS 音频格式或长度超出设备支持范围")
            audio.extend(frame)
            continue
        action, data = _event(frame)
        if action == "input.transcript.done":
            heard = data.get("text", "")
        elif action == "output.transcript.done":
            text = data.get("text", "")
        elif action in {"response.audio.stop", "response.interrupted", "session.closed"}:
            raise MossError("MOSS 语音回复中断")
        elif action == "response.ended":
            if data.get("status") != "completed" or not audio:
                raise MossError("MOSS 未返回完整语音")
            return Reply(heard, text, bytes(audio))


async def converse(api_key, pcm):
    if not api_key:
        raise MossError("缺少 MOSS API Key")
    if not 0 < len(pcm) <= INPUT_BYTES or len(pcm) % 2:
        raise MossError("设备录音须为 16 kHz 单声道 PCM16，最长 5 秒")
    try:
        async with connect(URL, additional_headers={"Authorization": f"Bearer {api_key}"},
                           open_timeout=12, close_timeout=2) as socket:
            await _send(socket, "attach_session", memory_scope="session")
            await _wait_for(socket, "session_attached")
            try:
                await _send(socket, "media.configure", playback="server",
                            output_audio={"format": "pcm16", "sample_rate": 24000})
                config = await _wait_for(socket, "media.configured")
                output = config.get("output_audio", {})
                if (config.get("error") or output.get("format") != "pcm16"
                        or output.get("sample_rate") != 24000 or output.get("channels", 1) != 1):
                    raise MossError("MOSS 未确认 24 kHz 单声道 PCM16 输出")
                await _send(socket, "mic_state", enabled=True)
                feeder = asyncio.create_task(_send_input(socket, pcm))
                try:
                    async with asyncio.timeout(30):
                        return await _receive_turn(socket)
                finally:
                    feeder.cancel()
                    await asyncio.gather(feeder, return_exceptions=True)
            finally:
                with contextlib.suppress(MossError, OSError, WebSocketException, TimeoutError):
                    await _send(socket, "session.close")
                    await _wait_for(socket, "session.closed", seconds=5)
    except InvalidStatus as error:
        raise MossError(f"MOSS 握手 HTTP {error.response.status_code}") from None
    except (WebSocketException, OSError, TimeoutError, ValueError) as error:
        raise MossError(f"MOSS 连接或语音会话失败（{type(error).__name__}）") from None
