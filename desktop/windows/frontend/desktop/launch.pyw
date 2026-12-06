"""Run the V64 workbench in its own Windows app window."""

from __future__ import annotations

import argparse
import ctypes
import hashlib
import json
import os
import socket
import subprocess
import sys
import threading
from contextlib import closing
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from urllib.error import URLError
from urllib.parse import unquote, urlsplit
from urllib.request import urlopen

from hardware_link import HardwareLink


PROJECT = Path(__file__).resolve().parent.parent
HOST = "127.0.0.1"
PORTS = (8547, 8546)
WORKBENCH = "/prototype.html?aipc=1"
HEALTH_PATH = "/__leef_desktop_ready"
HARDWARE_PATH = "/__leef_hardware"
INSTANCE = hashlib.sha256(os.fsencode(os.path.normcase(PROJECT))).hexdigest()
READY = f"leef-aipc-v64-usb:{INSTANCE}".encode()
ROOT_FILES = {
    path.name.casefold()
    for path in PROJECT.iterdir()
    if path.is_file() and path.suffix.casefold() in {".html", ".svg", ".png", ".ico", ".glb"}
}
ASSET_DIRS = {"assets", "design-demos"}


class WorkbenchHandler(SimpleHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def list_directory(self, _path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def do_POST(self):
        if self.path != HARDWARE_PATH:
            self.send_error(404)
            return
        host = f"{HOST}:{self.server.server_port}"
        if self.headers.get("Host") != host or self.headers.get("Origin") != f"http://{host}":
            self.send_error(403)
            return
        if self.headers.get_content_type() != "application/json":
            self.send_error(415)
            return
        try:
            length = int(self.headers.get("Content-Length", 0))
            if not 0 < length <= 512:
                raise ValueError("Invalid screen update length.")
            message = json.loads(self.rfile.read(length))
            reply = self.server.hardware.exchange(message)
        except (ValueError, UnicodeError):
            self.send_error(400)
            return
        body = json.dumps(reply, separators=(",", ":")).encode("ascii")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def send_head(self):
        if self.headers.get("Host") != f"{HOST}:{self.server.server_port}":
            self.send_error(403)
            return None

        request_path = unquote(urlsplit(self.path).path)
        if request_path == HEALTH_PATH:
            self.send_response(200)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(READY)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return BytesIO(READY)

        if request_path == "/":
            self.send_response(302)
            self.send_header("Location", WORKBENCH)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return None

        # The exported pages only need their own artwork and scripts.
        # Constrain the URL to the project so a local symlink cannot serve other files.
        parts = request_path.lstrip("/").split("/")
        if not parts or any(part in {"", ".", ".."} or "\\" in part or ":" in part for part in parts):
            self.send_error(404)
            return None
        if len(parts) == 1:
            allowed = parts[0].casefold() in ROOT_FILES
        else:
            allowed = parts[0] in ASSET_DIRS
        if not allowed or not (PROJECT / Path(*parts)).resolve().is_relative_to(PROJECT):
            self.send_error(404)
            return None

        return super().send_head()


class WorkbenchServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def server_bind(self):
        self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def find_browser() -> Path:
    candidates = (
        ("Microsoft", "Edge", "msedge.exe"),
        ("Google", "Chrome", "chrome.exe"),
    )
    for vendor, product, executable in candidates:
        for variable in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"):
            base = os.environ.get(variable)
            if base:
                path = Path(base) / vendor / product / "Application" / executable
                if path.is_file():
                    return path
    raise RuntimeError("没有找到 Microsoft Edge 或 Google Chrome，无法打开工作台。")


def open_workbench(browser: Path, origin: str) -> subprocess.Popen:
    profile = Path(os.environ["LOCALAPPDATA"]) / "LEEF" / "aipc-v64" / "browser-usb"
    profile.mkdir(parents=True, exist_ok=True)
    return subprocess.Popen(
        [
            str(browser),
            f"--user-data-dir={profile}",
            "--no-first-run",
            "--disable-background-mode",
            "--start-maximized",
            f"--app={origin}{WORKBENCH}",
        ],
        cwd=PROJECT,
    )


def same_running_project(origin: str) -> bool:
    try:
        with urlopen(f"{origin}{HEALTH_PATH}", timeout=1) as response:
            return response.read(len(READY) + 1) == READY
    except (OSError, URLError):
        return False


def main():
    parser = argparse.ArgumentParser(description="LEEF AIPC 桌面工作台")
    parser.add_argument("--serve", action="store_true", help="只启动本地预览服务")
    options = parser.parse_args()
    if not (PROJECT / "prototype.html").is_file() or not (PROJECT / "assets").is_dir():
        raise RuntimeError("缺少 V64 原型页面或素材，请在项目文件夹中启动。")
    browser = None if options.serve else find_browser()

    for port in PORTS:
        origin = f"http://{HOST}:{port}"
        if same_running_project(origin):
            if browser:
                open_workbench(browser, origin)
            return
    for port in PORTS:
        try:
            server = WorkbenchServer((HOST, port), partial(WorkbenchHandler, directory=str(PROJECT)))
        except OSError:
            continue
        origin = f"http://{HOST}:{port}"
        break
    else:
        raise RuntimeError("LEEF 工作台的本地端口正在使用。")

    server.hardware = HardwareLink()
    with server, closing(server.hardware):
        if browser is None:
            print(f"LEEF AIPC · {origin}{WORKBENCH}", flush=True)
            server.serve_forever()
            return

        serving = threading.Thread(target=server.serve_forever, name="leef-workbench", daemon=True)
        serving.start()
        try:
            window = open_workbench(browser, origin)
            if window.wait() != 0:
                raise RuntimeError("桌面窗口启动失败，请重新打开 LEEF AIPC。")
        finally:
            server.shutdown()
            serving.join()


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError) as error:
        if Path(sys.executable).stem.lower() == "pythonw":
            ctypes.windll.user32.MessageBoxW(None, str(error), "LEEF AIPC", 0x10)
        else:
            raise

