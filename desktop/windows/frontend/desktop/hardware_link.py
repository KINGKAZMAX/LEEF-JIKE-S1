"""The recording workbench's loopback-only link to the installed LEEF board."""

import json
import queue
import struct
import subprocess
import sys
import threading
import time
from pathlib import Path


ROOT = Path(__file__).resolve().parents[2] / "leef-mosaico"
ORGANIZE_STEPS = {1, 2, 3, 4, 10, 11, 12, 14, 15, 20, 21, 22, 30}
PACKET = struct.Struct("<BBBBIIBBB")


class HardwareLink:
    def __init__(self):
        self._lock = threading.Lock()
        self._process = None
        self._owner = 0
        self._seen_at = 0.0

    def _start(self):
        command = ROOT / "mosaico.py"
        if not command.is_file():
            raise FileNotFoundError(command)
        python = Path(sys.executable)
        if python.stem.casefold() == "pythonw":
            python = python.with_name("python.exe")
        self._replies = queue.Queue()
        self._process = subprocess.Popen(
            [str(python), str(command), "leef-screen-link"],
            cwd=ROOT, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, encoding="ascii", bufsize=1,
            creationflags=subprocess.CREATE_NO_WINDOW,
        )
        threading.Thread(
            target=self._read, args=(self._process.stdout, self._replies),
            daemon=True, name="leef-iris-replies",
        ).start()

    @staticmethod
    def _read(stream, replies):
        with stream:
            for line in stream:
                replies.put(line)
        replies.put(None)

    def _close(self):
        if self._process is None:
            return
        process, self._process = self._process, None
        try:
            process.stdin.close()
        except OSError:
            pass
        try:
            process.wait(timeout=3)
        except subprocess.TimeoutExpired:
            process.terminate()
            process.wait(timeout=2)

    def close(self):
        with self._lock:
            self._close()

    def exchange(self, message):
        if not isinstance(message, dict):
            raise ValueError("Expected an object.")
        client, ack = message.get("client"), message.get("ack")
        view = message.get("view")
        stats = message.get("stats", [0, 0, 0])
        if (type(client) is not int or not 0 < client <= 0xFFFFFFFF
                or type(ack) is not int or not 0 <= ack <= 0xFFFFFFFF
                or not isinstance(view, list) or len(view) != 3
                or any(type(value) is not int for value in view)
                or not isinstance(stats, list) or len(stats) != 3
                or any(type(value) is not int or not 0 <= value <= 255 for value in stats)):
            raise ValueError("Invalid LEEF screen-link request.")
        scene, page, rules = view
        if not (
            view == [0, 0, 0]
            or (scene in (1, 2) and page in ORGANIZE_STEPS and 0 <= rules <= 7)
            or (scene == 3 and 0 <= page < 49 and rules == 0)
        ):
            raise ValueError("Unknown LEEF view.")

        with self._lock:
            now = time.monotonic()
            if self._owner != client and now - self._seen_at < 2.5 and message.get("focused") is not True:
                return {"status": "busy"}
            self._owner, self._seen_at = client, now
            try:
                if self._process is None or self._process.poll() is not None:
                    self._close()
                    self._start()
                packet = PACKET.pack(1, scene, page, rules, client, ack, *stats)
                self._process.stdin.write(packet.hex() + "\n")
                self._process.stdin.flush()
                reply = self._replies.get(timeout=8)
                if reply is None:
                    raise OSError("The Iris relay exited.")
                return json.loads(reply)
            except (OSError, ValueError, queue.Empty):
                self._close()
                return {"status": "waiting"}
