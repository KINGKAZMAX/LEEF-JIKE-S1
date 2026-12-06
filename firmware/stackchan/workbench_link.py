"""Serve the original LEEF workbench and its local USB bridge."""

import argparse
from contextlib import contextmanager
from functools import partial
from http.server import ThreadingHTTPServer
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from io import BytesIO
import json
from pathlib import Path
import re
import struct
import sys
import threading
import time
from typing import NamedTuple
from urllib.parse import parse_qs, urlsplit

import serial
from serial.tools import list_ports
from media_assistant import MediaAssistant, MediaError
from stackchan_voice import provider_from_env as factory_provider
from moss_voice import provider_from_env as moss_provider

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / "workbench"
HOST = "127.0.0.1"
PORTRAITS = 12
STEPS = {1, 2, 3, 4, 10, 11, 12, 14, 15, 20, 21, 22, 30}
REQUEST = struct.Struct("<BBBBIIBBB")
REQUEST_EXT = struct.Struct("<BI")
REPLY = struct.Struct("<BBBBI")
REPLY_EXT = struct.Struct("<BBI")
GESTURE = struct.Struct("<BBBBBH")
MEDIA_CHUNK = 4096
MAX_CAPTURE = {"J": 96 * 1024, "A": 6 * 16000 * 2}
MAX_PLAYBACK = 15 * 16000 * 2
MAX_QUESTION_BYTES = 144
MAX_ANSWER_BYTES = 288
SCREEN_WIDTH = 320
SCREEN_SIDE = 240
SCREEN_BYTES = SCREEN_SIDE * SCREEN_SIDE * 2


class MediaCapture(NamedTuple):
    id: int
    kind: str
    size: int
    photo_id: int


def display_text(text, limit):
    content = " ".join(text.split()).encode("utf-8", "replace")
    return content[:limit].decode("utf-8", "ignore").encode("utf-8")


def decode_screen(data):
    pixels = bytearray()
    offset = 0
    while offset < len(data):
        control = data[offset]
        words = (control & 127) + 1
        repeat = bool(control & 128)
        offset += 1
        stop = offset + (2 if repeat else words * 2)
        if stop > len(data) or len(pixels) + words * 2 > SCREEN_BYTES:
            raise ValueError("Invalid screen packet.")
        pixels.extend(data[offset:stop] * (words if repeat else 1))
        offset = stop
    if len(pixels) != SCREEN_BYTES:
        raise ValueError("Incomplete screen frame.")
    return bytes(pixels)


def esp_ports():
    return sorted(info.device for info in list_ports.comports()
                  if info.vid == 0x303A and info.pid in {0x1001, 0x8119})


def select_port(explicit):
    if explicit:
        return explicit
    devices = esp_ports()
    return devices[0] if len(devices) == 1 else None


def connect(device):
    port = serial.Serial(baudrate=115200, timeout=0.065, write_timeout=0.4)
    port.dtr = False
    port.rts = False
    port.port = device
    port.open()
    return port


def parse_reply(raw):
    version, scene, page, rules, sequence = REPLY.unpack_from(raw)
    result = {"status": "connected", "view": [scene, page, rules], "sequence": sequence}
    if version == 1:
        keys = list(raw[REPLY.size:])
    elif version == 2:
        portrait, count, gesture_sequence = REPLY_EXT.unpack_from(raw, REPLY.size)
        offset = REPLY.size + REPLY_EXT.size
        if portrait >= PORTRAITS or offset + count > len(raw):
            raise ValueError("Invalid device state.")
        keys = list(raw[offset:offset + count])
        events = list(GESTURE.iter_unpack(raw[offset + count:]))
        if len(events) > 8 or any(kind not in (1, 2, 3, 4) or max(x0, y0, x1, y1) > 239
                                  or duration > 5000 for kind, x0, y0, x1, y1, duration in events):
            raise ValueError("Invalid touch event.")
        result.update(portrait=portrait, gestureSequence=gesture_sequence, gestures=events)
    else:
        raise ValueError("Invalid device protocol.")
    if len(keys) > 8 or any(key not in range(4, 8) for key in keys):
        raise ValueError("Invalid hardware input.")
    result["keys"] = keys
    return result


def exchange(port, ticket, hex_packet):
    prefix = f"LEEF1 {ticket:08x} ".encode("ascii")
    port.write(prefix + hex_packet.encode("ascii") + b"\n")
    deadline = time.monotonic() + 1.2
    pending = b""
    while time.monotonic() < deadline:
        pending += port.read_until(b"\n", 256)
        if not pending.endswith(b"\n"):
            if len(pending) >= 256:
                pending = b""
            continue
        line, pending = pending.strip(), b""
        if not line.startswith(prefix):
            continue
        try:
            return parse_reply(bytes.fromhex(line[len(prefix):].decode("ascii")))
        except (ValueError, UnicodeError, struct.error):
            return {"status": "incompatible"}
    raise TimeoutError("LEEF firmware did not reply")


def validate_message(message):
    if not isinstance(message, dict):
        raise ValueError("Expected an object.")
    client, ack, view = (message.get(key) for key in ("client", "ack", "view"))
    stats = message.get("stats", [0, 0, 0])
    if (type(client) is not int or not 0 < client <= 0xFFFFFFFF
            or type(ack) is not int or not 0 <= ack <= 0xFFFFFFFF
            or not isinstance(view, list) or len(view) != 3 or any(type(x) is not int for x in view)
            or not isinstance(stats, list) or len(stats) != 3
            or any(type(x) is not int or not 0 <= x <= 255 for x in stats)):
        raise ValueError("Invalid view packet.")
    scene, page, rules = view
    if not (view == [0, 0, 0] or (scene in (1, 2) and page in STEPS and 0 <= rules <= 7)
            or (scene == 3 and 0 <= page < 49 and rules == 0)):
        raise ValueError("Unknown view.")
    gesture_ack = message.get("gestureAck")
    portrait = message.get("portrait", 255)
    if ("gestureAck" in message and (type(gesture_ack) is not int or not 0 <= gesture_ack <= 0xFFFFFFFF)
            or type(portrait) is not int or portrait not in (*range(PORTRAITS), 255)):
        raise ValueError("Invalid gesture packet.")
    return client, ack, view, stats, gesture_ack, portrait


class StackChanLink:
    def __init__(self, explicit=None):
        self.explicit = explicit
        self.port = None
        self.lock = threading.Lock()
        self.owner = 0
        self.seen_at = 0.0
        self.ticket = 0
        self.modern = None
        self.media_supported = False
        self.media_retry = 0.0
        self.screen_lock = threading.Lock()
        self.screen_cache = None
        self.screen_read_at = 0.0

    def _close(self):
        if self.port:
            self.port.close()
            self.port = None
        self.modern = None
        self.media_supported = False
        self.media_retry = 0.0

    def close(self):
        with self.lock:
            self._close()

    def _open(self):
        if self.port is None and (device := select_port(self.explicit)):
            self.port = connect(device)
        return self.port is not None

    def _send(self, packet):
        self.ticket = (self.ticket + 1) & 0xFFFFFFFF
        return exchange(self.port, self.ticket, packet.hex())

    def exchange(self, message):
        client, ack, view, stats, gesture_ack, portrait = validate_message(message)
        with self.lock:
            now = time.monotonic()
            if client != self.owner and now - self.seen_at < 2.5 and message.get("focused") is not True:
                return {"status": "busy"}
            self.owner, self.seen_at = client, now
            try:
                if not self._open():
                    return {"status": "waiting"}
                if gesture_ack is not None and self.modern is not False:
                    packet = REQUEST.pack(2, *view, client, ack, *stats) + REQUEST_EXT.pack(portrait, gesture_ack)
                    try:
                        reply = self._send(packet)
                        if reply["status"] == "connected" and "portrait" in reply:
                            self.modern = True
                            return reply
                        if self.modern is True:
                            return reply
                    except TimeoutError:
                        if self.modern is True:
                            raise
                    self.modern = False
                return self._send(REQUEST.pack(1, *view, client, ack, *stats))
            except (OSError, serial.SerialException):
                self._close()
                return {"status": "waiting"}

    def _media_line(self, seconds=1.3):
        deadline = time.monotonic() + seconds
        pending = b""
        while time.monotonic() < deadline:
            pending += self.port.read_until(b"\n", 128)
            if pending.endswith(b"\n"):
                line, pending = pending.rstrip(b"\r\n"), b""
                if line.startswith(b"LEEFM "):
                    return line[6:].decode("ascii")
            elif len(pending) >= 128:
                pending = b""
        raise TimeoutError("No reply from the device media channel.")

    @contextmanager
    def _media_connection(self):
        with self.lock:
            try:
                if not self._open():
                    raise ConnectionError("The device is offline.")
                yield
            except (serial.SerialException, TimeoutError, UnicodeError):
                self._close()
                raise

    def _media_call(self, command, seconds=1.3):
        self.port.write(("LEEFM " + command + "\n").encode("ascii"))
        return self._media_line(seconds)

    def _media_exact(self, count):
        deadline = time.monotonic() + 2.0
        chunks = bytearray()
        while len(chunks) < count and time.monotonic() < deadline:
            chunks.extend(self.port.read(count - len(chunks)))
        if len(chunks) != count:
            raise TimeoutError("The device did not finish sending the media chunk.")
        return chunks

    def media_info(self, kind):
        if kind not in MAX_CAPTURE:
            raise ValueError("Unsupported capture kind.")
        with self._media_connection():
            if time.monotonic() < self.media_retry:
                raise ConnectionError("The device media channel is unavailable.")
            try:
                reply = self._media_call("INFO " + kind, 1.3 if self.media_supported else 0.26)
            except TimeoutError:
                if self.media_supported:
                    raise
                # Older firmware ignores this request. Keep its workbench connection open.
                self.media_retry = time.monotonic() + 8
                raise ConnectionError("The device media channel is unavailable.") from None
            if reply == "EMPTY":
                self.media_supported = True
                return None
            match = re.fullmatch(r"INFO ([0-9]{1,10}) ([JA]) ([0-9]{1,6})(?: ([0-9]{1,10}))?", reply)
            if not match:
                raise ValueError("Invalid media reply.")
            capture_id, actual, total, attached = match.groups()
            media_id, size, photo_id = int(capture_id), int(total), int(attached or 0)
            if (not 0 < media_id <= 0xFFFFFFFF or actual != kind or not 0 < size <= MAX_CAPTURE[kind]
                    or photo_id > 0xFFFFFFFF or kind == "J" and photo_id or kind == "A" and size % 2
            ):
                raise ValueError("Invalid capture size.")
            self.media_supported = True
            return MediaCapture(media_id, kind, size, photo_id)

    def _read_chunks(self, command, identifier, size):
        data = bytearray()
        while len(data) < size:
            with self._media_connection():
                amount = min(MEDIA_CHUNK, size - len(data))
                if self._media_call(f"{command} {identifier} {len(data)} {amount}") != f"DATA {amount}":
                    raise ValueError("The device data changed during transfer.")
                data.extend(self._media_exact(amount))
        return bytes(data)

    def media_fetch(self, capture):
        with self.screen_lock:  # same shared-link reason as media_play
            return self._read_chunks("GET", capture.id, capture.size)

    def screen_frame(self, after):
        with self.screen_lock:
            cached = self.screen_cache
            if not cached or time.monotonic() - self.screen_read_at >= 0.08:
                with self._media_connection():
                    header = self._media_call(f"FRAME {cached[0] if cached else 0}")
                if header != "SAME" or not cached:
                    match = re.fullmatch(r"FRAME ([0-9]{1,10}) ([0-9]{1,6})", header)
                    if not match:
                        raise ValueError("Screen mirroring is unavailable.")
                    revision, length = map(int, match.groups())
                    if not revision or revision > 0xFFFFFFFF or not 0 < length <= 2 * SCREEN_BYTES:
                        raise ValueError("Invalid screen length.")
                    pixels = decode_screen(self._read_chunks("PIXELS", revision, length))
                    cached = self.screen_cache = (revision, pixels)
                self.screen_read_at = time.monotonic()
            return cached if cached[0] != after else None

    def screen_gesture(self, gesture):
        limits = (SCREEN_WIDTH, SCREEN_SIDE, SCREEN_WIDTH, SCREEN_SIDE, 5001)
        if (not isinstance(gesture, list) or len(gesture) != len(limits) or
                any(type(value) is not int or not 0 <= value < limit for value, limit in zip(gesture, limits))):
            raise ValueError("Invalid touchscreen gesture.")
        with self._media_connection():
            return self._media_call("INPUT " + " ".join(map(str, gesture))) == "OK"

    def media_play(self, media_id, pcm, question="", answer="", *, with_photo=False):
        if not 0 < len(pcm) <= MAX_PLAYBACK or len(pcm) % 2:
            raise ValueError("Invalid playback size.")
        # The screen mirror shares this USB serial link and pulls 115 KB frames;
        # pause it for the ~1-2 s upload so the device's 3 s chunk timeout holds.
        with self.screen_lock:
            self._media_play(media_id, pcm, question, answer, with_photo)

    def _media_play(self, media_id, pcm, question, answer, with_photo):
        with self._media_connection():
            if self._media_call(f"PUT {media_id} {len(pcm)}") != "OK":
                raise OSError("The speaker is busy or this turn has ended.")
            if answer := display_text(answer, MAX_ANSWER_BYTES):
                question = display_text(question, MAX_QUESTION_BYTES)
                status = self._media_call(f"TEXT {len(question)} {len(answer)} {int(with_photo)}")
                if status == "READY":
                    self.port.write(question + answer)
                    if self._media_line() != "OK":
                        raise OSError("The device did not receive the reply text.")
                elif status != "ERR":
                    raise OSError("The device did not accept the reply text.")
        for offset in range(0, len(pcm), MEDIA_CHUNK):
            with self._media_connection():
                block = memoryview(pcm)[offset:offset + MEDIA_CHUNK]
                if self._media_call(f"CHUNK {offset} {len(block)}") != "READY":
                    raise OSError("The speaker transfer was interrupted.")
                self.port.write(block)
                if self._media_line() != "OK":
                    raise OSError("The speaker could not receive the chunk.")
        with self._media_connection():
            if self._media_call("PLAY") != "OK":
                raise OSError("The device could not start playback.")

    def media_fail(self, media_id, *, offline=False):
        if media_id:
            with self._media_connection():
                self._media_call(f"FAIL {media_id} {int(offline)}")

    def media_thinking(self, media_id, text=""):
        text = display_text(text, MAX_QUESTION_BYTES)
        with self._media_connection():
            # Earlier firmware acknowledges THINK immediately, without receiving text.
            if self._media_call(f"THINK {media_id} {len(text)}") == "READY":
                self.port.write(text)
                if self._media_line() != "OK":
                    raise OSError("The device did not receive the transcript.")


def load_workbench():
    launch = FRONTEND / "desktop/launch.pyw"
    if not launch.is_file():
        raise SystemExit("先运行 python3 prepare.py --workbench 解包原工作台。")
    sys.path.insert(0, str(launch.parent))
    loader = SourceFileLoader("leef_original_workbench", str(launch))
    module = module_from_spec(spec_from_loader(loader.name, loader))
    loader.exec_module(module)
    return module


def replace_once(source, before, after):
    if source.count(before) != 1:
        raise ValueError(f"Web workbench hook no longer matches: {before[:75]}")
    return source.replace(before, after)


def workbench_handler(original, simulated=False):
    source = (FRONTEND / "prototype.html").read_text(encoding="utf-8")
    hook = (ROOT / "workbench_hooks.js").read_text(encoding="utf-8")
    anchor = " function announce(message){feedback.textContent=message;}"
    source = replace_once(source, anchor, hook + "\n" + anchor)
    hidden_keys = """<style>
[data-aipc-desktop] #v4-hardware :is(.v4-physical-keys,.v4-key-labels,.v4-key-hint){display:none!important}
[data-aipc-desktop] .lx-workflow-hint{display:none!important}
[data-aipc-desktop] .leef-linked-screen{display:inline-block;margin:8px 0;font-size:13px}
[data-aipc-desktop] .leef-linked-screen[hidden]{display:none!important}
</style>"""
    source = replace_once(source, "</head>", hidden_keys + "\n</head>")
    script = (ROOT / "workbench_bridge.js").read_text(encoding="utf-8")
    assistant = (ROOT / "assistant.html").read_text(encoding="utf-8").replace(
        "__LEEF_SCREEN_MODE__", "preview" if simulated else "hardware")
    if simulated:
        script = script.replace("Stack-chan 已连接", "Stack-chan 本地模拟已连接")
    organize = (FRONTEND / "assets/organize/player.js").read_text(encoding="utf-8")
    organize = replace_once(organize, "function end(point,cancelled) {", "function end(point,cancelled,heldMs) {")
    organize = replace_once(organize, "performance.now()-start.at>=420", "(heldMs??performance.now()-start.at)>=420")

    class Handler(original.WorkbenchHandler):
        def _media_response(self, body, mime, status=200, headers=None):
            self.send_response(status)
            self.send_header("Content-Type", mime)
            if status != 204:
                self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            for name, value in (headers or {}).items():
                self.send_header(name, str(value))
            self.end_headers()
            return BytesIO(body)

        def _media_json(self, message, status=200):
            return self._media_response(json.dumps(message, ensure_ascii=False).encode("utf-8"),
                                        "application/json; charset=utf-8", status)

        def _device_page(self):
            return self._media_response(assistant.encode("utf-8"), "text/html; charset=utf-8")

        def _screen_headers(self):
            return {}

        def send_head(self):
            if self.headers.get("Host") != f"{HOST}:{self.server.server_port}":
                return super().send_head()
            url = urlsplit(self.path)
            path = url.path
            if path == "/assistant":
                return self._device_page()
            if path == "/__leef_screen/frame":
                after = parse_qs(url.query).get("after", ["0"])[0]
                if not re.fullmatch(r"[0-9]{1,10}", after) or int(after) > 0xFFFFFFFF:
                    self.send_error(400)
                    return None
                try:
                    frame = self.server.hardware.screen_frame(int(after))
                except (OSError, ValueError):
                    self.send_error(503)
                    return None
                headers = self._screen_headers()
                if not frame:
                    return self._media_response(b"", "application/octet-stream", 204, headers)
                revision, pixels = frame
                headers["X-LEEF-Frame"] = revision
                return self._media_response(pixels, "application/octet-stream", headers=headers)
            if path == "/__leef_media/state":
                return self._media_json(self.server.assistant.view())
            if path in {"/__leef_media/photo", "/__leef_media/reply.wav"}:
                kind, mime = ("photo", "image/jpeg") if path.endswith("/photo") else ("audio", "audio/wav")
                body = self.server.assistant.content(kind)
                if body:
                    return self._media_response(body, mime)
                self.send_error(404)
                return None
            overrides = {
                original.WORKBENCH.split("?")[0]: (source, "text/html"),
                "/assets/aipc-desktop/hardware-link.js": (script, "text/javascript"),
                "/assets/organize/player.js": (organize, "text/javascript"),
            }
            if path not in overrides:
                return super().send_head()
            content, mime = overrides[path]
            body = content.encode("utf-8")
            return self._media_response(body, mime + "; charset=utf-8")

        def do_POST(self):
            path = urlsplit(self.path).path
            if path != "/__leef_screen/input":
                return super().do_POST()
            host = f"{HOST}:{self.server.server_port}"
            if self.headers.get("Host") != host or self.headers.get("Origin") != f"http://{host}":
                self.send_error(403)
                return
            if self.headers.get_content_type() != "application/json":
                self.send_error(415)
                return
            try:
                length = int(self.headers.get("Content-Length", 0))
                if not 0 < length <= 4096:
                    raise ValueError
                message = json.loads(self.rfile.read(length))
                if not isinstance(message, dict):
                    raise ValueError
                if not self.server.hardware.screen_gesture(message.get("gesture")):
                    self.send_error(409)
                    return
            except (ValueError, UnicodeError):
                self.send_error(400)
                return
            except OSError:
                self.send_error(503)
                return
            with self._media_json({}) as response:
                self.wfile.write(response.read())

    return Handler


def relay(explicit):
    """Keep the former line interface available for older preview clients."""
    port = None
    try:
        for ticket, line in enumerate(sys.stdin, start=1):
            reply = {"status": "waiting"}
            try:
                if port is None and (device := select_port(explicit)):
                    port = connect(device)
                if port is not None:
                    reply = exchange(port, ticket & 0xFFFFFFFF, line.strip())
            except (OSError, serial.SerialException):
                if port:
                    port.close()
                    port = None
            print(json.dumps(reply, separators=(",", ":")), flush=True)
    finally:
        if port:
            port.close()


def serve(explicit, port):
    original = load_workbench()
    handler = partial(workbench_handler(original), directory=FRONTEND)
    error = "等待接入 StackChan World 的原厂语音会话。"
    try:
        provider = moss_provider() or factory_provider()
    except MediaError as exc:
        provider, error = None, str(exc)
    with ThreadingHTTPServer((HOST, port), handler) as server:
        server.hardware = StackChanLink(explicit)
        server.assistant = MediaAssistant(server.hardware, provider, provider_error=error)
        print(f"http://{HOST}:{server.server_port}{original.WORKBENCH}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
        finally:
            server.assistant.close()
            server.hardware.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", help="USB serial port. Defaults to one detected ESP32 USB port.")
    parser.add_argument("--port", type=int, default=8547, help="Loopback HTTP port.")
    parser.add_argument("--relay", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.relay:
        relay(args.serial)
    else:
        serve(args.serial, args.port)
