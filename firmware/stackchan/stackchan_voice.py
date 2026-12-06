"""Receive speech from the Voice Agent provisioned for the original StackChan."""

from contextlib import contextmanager
import ctypes
from ctypes.util import find_library
from io import BytesIO
import json
import os
from pathlib import Path
import struct
import time
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
import uuid

from media_assistant import MAX_REPLY, SAMPLE_RATE, MediaError

FRAME_MS = 60
SAMPLES = SAMPLE_RATE * FRAME_MS // 1000
FRAME_BYTES = SAMPLES * 2
CAMERA_TOOL = "self.camera.take_photo"
MCP_VERSION = "2024-11-05"


class AudioCodec:
    def __init__(self):
        pathname = find_library("opus")
        if not pathname and Path("/opt/homebrew/lib/libopus.dylib").is_file():
            pathname = "/opt/homebrew/lib/libopus.dylib"
        if not pathname:
            raise MediaError("当前电脑缺少 StackChan 使用的 Opus 编解码库。")
        try:
            self.lib = ctypes.CDLL(pathname)
        except OSError:
            raise MediaError("系统的 Opus 库未能加载。") from None
        integer, context = ctypes.c_int, ctypes.c_void_p
        pcm, error = ctypes.POINTER(ctypes.c_int16), ctypes.POINTER(integer)
        functions = {
            "opus_encoder_create": ([integer, integer, integer, error], context),
            "opus_decoder_create": ([integer, integer, error], context),
            "opus_encoder_destroy": ([context], None),
            "opus_decoder_destroy": ([context], None),
            "opus_encode": ([context, pcm, integer, context, integer], integer),
            "opus_decode": ([context, ctypes.c_char_p, integer, pcm, integer, integer], integer),
        }
        for name, (arguments, result) in functions.items():
            function = getattr(self.lib, name)
            function.argtypes, function.restype = arguments, result

    @contextmanager
    def open_codec(self, encoder):
        error = ctypes.c_int()
        if encoder:
            handle = self.lib.opus_encoder_create(SAMPLE_RATE, 1, 2048, ctypes.byref(error))
            close = self.lib.opus_encoder_destroy
        else:
            handle = self.lib.opus_decoder_create(SAMPLE_RATE, 1, ctypes.byref(error))
            close = self.lib.opus_decoder_destroy
        if not handle:
            raise MediaError("StackChan 的 Opus 音频初始化失败。")
        try:
            yield handle
        finally:
            close(handle)

    def encode(self, pcm):
        result = ctypes.create_string_buffer(1276)
        with self.open_codec(encoder=True) as encoder:
            for offset in range(0, len(pcm), FRAME_BYTES):
                frame = pcm[offset:offset + FRAME_BYTES].ljust(FRAME_BYTES, b"\0")
                samples = (ctypes.c_int16 * SAMPLES).from_buffer_copy(frame)
                length = self.lib.opus_encode(encoder, samples, SAMPLES, result, ctypes.sizeof(result))
                if length <= 0:
                    raise MediaError("StackChan 录音编码失败。")
                yield result.raw[:length]

    def decode(self, decoder, packet):
        capacity = SAMPLE_RATE * 120 // 1000
        buffer = (ctypes.c_int16 * capacity)()
        count = self.lib.opus_decode(decoder, packet, len(packet), buffer, capacity, 0)
        if count < 0:
            raise MediaError("StackChan 返回了无效的 Opus 音频。")
        return ctypes.string_at(buffer, count * 2)


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def valid_endpoint(url, scheme):
    try:
        parsed = urlsplit(url)
        return parsed.scheme == scheme and parsed.hostname and not (parsed.username or parsed.password or parsed.fragment)
    except ValueError:
        return False


def camera_answer(vision, image, question, device_headers):
    endpoint, token = vision.get("url"), vision.get("token", "")
    if not isinstance(endpoint, str) or not valid_endpoint(endpoint, "https") or not isinstance(token, str):
        return "StackChan 原厂会话没有提供可用的看图服务。", False
    boundary = "leef-" + uuid.uuid4().hex
    prefix = (f'--{boundary}\r\nContent-Disposition: form-data; name="question"\r\n\r\n'
              f'{question[:800]}\r\n--{boundary}\r\n'
              'Content-Disposition: form-data; name="file"; filename="capture.jpg"\r\n'
              'Content-Type: image/jpeg\r\n\r\n').encode()
    fields = {**device_headers, "Content-Type": f"multipart/form-data; boundary={boundary}"}
    if token:
        fields["Authorization"] = f"Bearer {token}"
    request = Request(endpoint, prefix + image + f"\r\n--{boundary}--\r\n".encode(), fields, method="POST")
    try:
        with build_opener(NoRedirects()).open(request, timeout=12) as stream:
            result = stream.read(65537)
        if result and len(result) <= 65536:
            return result.decode("utf-8", "replace"), True
    except (OSError, URLError, ValueError):
        pass
    return "StackChan 的看图服务暂不可用。", False


class FactoryAgent:
    label = "StackChan World · 原厂小智音色"

    def __init__(self, endpoint, token, device, client, version):
        if not valid_endpoint(endpoint, "wss"):
            raise MediaError("请使用原厂语音会话提供的 WSS 地址。")
        self.endpoint = endpoint
        self.version = version
        self.headers = {"Authorization": "Bearer " + token, "Protocol-Version": str(version),
                        "Device-Id": device, "Client-Id": client}
        self.device_headers = {"Device-Id": device, "Client-Id": client}
        self.codec = AudioCodec()

    def _pack(self, packet, number):
        if self.version == 2:
            return struct.pack("!HHIII", 2, 0, 0, number * FRAME_MS, len(packet)) + packet
        if self.version == 3:
            return struct.pack("!BBH", 0, 0, len(packet)) + packet
        return packet

    def _unpack(self, message):
        if self.version == 2:
            version, kind, _, _, size = struct.unpack_from("!HHIII", message)
            offset = 16
            if version != 2:
                raise MediaError("StackChan 音频版本与原厂配置不一致。")
        elif self.version == 3:
            kind, _, size = struct.unpack_from("!BBH", message)
            offset = 4
        else:
            return message
        if kind or size != len(message) - offset:
            raise MediaError("StackChan 返回了异常的音频包。")
        return message[offset:]

    def converse(self, pcm, photo, heard, replying):
        try:
            from websockets.sync.client import connect
            from websockets.exceptions import WebSocketException
        except ImportError:
            raise MediaError("启动桥接时需包含 StackChan 的 WebSocket 依赖。") from None
        try:
            with connect(self.endpoint, additional_headers=self.headers, open_timeout=8,
                         close_timeout=2, max_size=2**18) as socket:
                return self._turn(socket, pcm, photo, heard, replying)
        except (WebSocketException, OSError, ValueError, struct.error):
            raise MediaError("原厂小智语音会话未能完成。") from None

    def _turn(self, socket, pcm, photo, heard, replying):
        socket.send(json.dumps({
            "type": "hello", "version": self.version, "transport": "websocket",
            "features": {"mcp": photo is not None},
            "audio_params": {"format": "opus", "sample_rate": SAMPLE_RATE, "channels": 1, "frame_duration": FRAME_MS},
        }))
        hello = json.loads(socket.recv(timeout=10))
        if not isinstance(hello, dict):
            raise MediaError("原厂小智语音会话握手失败。")
        session = hello.get("session_id")
        if hello.get("type") != "hello" or hello.get("transport") != "websocket" or not session:
            raise MediaError("原厂小智语音会话握手失败。")

        def send(**body):
            socket.send(json.dumps({"session_id": session, **body}, ensure_ascii=False))

        send(type="listen", state="start", mode="manual")
        for i, packet in enumerate(self.codec.encode(pcm)):
            socket.send(self._pack(packet, i))
        send(type="listen", state="stop")

        voice = BytesIO()
        questions, sentences, vision = [], [], {}
        used_photo = False
        deadline = time.monotonic() + 55
        with self.codec.open_codec(encoder=False) as decoder:
            while (remaining := deadline - time.monotonic()) > 0:
                message = socket.recv(timeout=remaining)
                if isinstance(message, bytes):
                    samples = self.codec.decode(decoder, self._unpack(message))
                    if voice.tell() + len(samples) > MAX_REPLY:
                        raise MediaError("原厂小智的回复超过当前设备的播放长度。")
                    voice.write(samples)
                    continue
                event = json.loads(message)
                if not isinstance(event, dict):
                    continue
                kind, word = event.get("type"), event.get("text")
                if kind == "stt" and isinstance(word, str):
                    questions.append(word)
                    heard(word)
                elif kind == "tts":
                    if event.get("state") == "stop":
                        break
                    if event.get("state") == "sentence_start" and isinstance(word, str):
                        sentences.append(word)
                        replying("".join(sentences))
                elif kind == "mcp" and photo:
                    used_photo = self._camera_event(event.get("payload", {}), photo, vision, send) or used_photo
                elif kind == "alert":
                    raise MediaError("原厂小智语音服务暂不可用。")

        if not voice.tell():
            raise MediaError("原厂小智会话暂未返回语音。")
        if photo is not None and not used_photo:
            raise MediaError("原厂小智会话暂未处理这张照片。")
        return "".join(questions), "".join(sentences) or "语音回复", voice.getvalue()

    def _camera_event(self, request, photo, vision, send):
        if not isinstance(request, dict) or "id" not in request:
            return False
        method = request.get("method")
        params = request.get("params")
        params = params if isinstance(params, dict) else {}
        payload = {"jsonrpc": "2.0", "id": request["id"]}
        succeeded = False
        if method == "initialize":
            capabilities = params.get("capabilities")
            supplied = capabilities.get("vision") if isinstance(capabilities, dict) else None
            if isinstance(supplied, dict):
                vision.update(supplied)
            result = {"protocolVersion": MCP_VERSION, "capabilities": {"tools": {}},
                      "serverInfo": {"name": "LEEF StackChan", "version": "1.0"}}
        elif method == "tools/list":
            result = {"tools": [{
                "name": CAMERA_TOOL, "description": "Answer a question using the photo selected on StackChan.",
                "inputSchema": {"type": "object", "properties": {"question": {"type": "string"}},
                                "required": ["question"]},
            }]}
        elif method == "tools/call" and params.get("name") == CAMERA_TOOL:
            arguments = params.get("arguments")
            question = arguments.get("question") if isinstance(arguments, dict) else None
            text, succeeded = camera_answer(vision, photo, question if isinstance(question, str) else "",
                                             self.device_headers)
            result = {"content": [{"type": "text", "text": text}], "isError": not succeeded}
        else:
            send(type="mcp", payload={**payload, "error": {"code": -32601, "message": "Unknown method"}})
            return False
        send(type="mcp", payload={**payload, "result": result})
        return succeeded


def provider_from_env():
    values = [os.environ.get("LEEF_STACKCHAN_" + name, "").strip()
              for name in ("WS_URL", "TOKEN", "DEVICE_ID", "CLIENT_ID")]
    if not all(values):
        return None
    version = os.environ.get("LEEF_STACKCHAN_PROTOCOL", "1")
    if version not in {"1", "2", "3"}:
        raise MediaError("StackChan 语音协议版本应与原厂配置一致。")
    return FactoryAgent(*values, int(version))
