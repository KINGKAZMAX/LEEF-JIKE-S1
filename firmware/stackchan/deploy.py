"""Pack, check, flash, or restore a LEEF Stack-chan K151 image."""

import argparse
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from datetime import datetime

from workbench_link import select_port


ROOT = Path(__file__).resolve().parent
BUILD = ROOT / ".pio/build/stackchan"
OUTPUT = ROOT / "release"
IMAGE_NAME = "LEEF-StackChan-K151.bin"
BACKUP_ROOT = ROOT.parents[2] / "StackChan/.device-backups"
DEVICE_LOG = ROOT.parents[2] / "StackChan/firmware/flash-V1.6.2.log"
FLASH_BYTES = 16 * 1024 * 1024


def checksum(file):
    with file.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def run_tool(*args, on_device=False):
    process = subprocess.run([sys.executable, "-m", "esptool", "--chip", "esp32s3", *map(str, args)],
                             stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    output = process.stdout
    if on_device:
        output = re.sub(r"(?im)(\bMAC\s*:\s*)[^\r\n]+", r"\1[hidden]", output)
    print(output.strip(), flush=True)
    process.check_returncode()
    return process.stdout


def bundle(output=OUTPUT):
    output.mkdir(parents=True, exist_ok=True)
    image = output / IMAGE_NAME
    partial = image.with_suffix(".tmp")
    run_tool("merge-bin", "-o", partial, "0x0", BUILD / "bootloader.bin",
             "0x8000", BUILD / "partitions.bin", "0x10000", BUILD / "firmware.bin")
    partial.replace(image)
    (output / "SHA256SUMS").write_text(f"{checksum(image)}  {image.name}\n", encoding="ascii")
    check(output)


def check(output=OUTPUT):
    image, digest = output / IMAGE_NAME, output / "SHA256SUMS"
    if not image.is_file() or not digest.is_file():
        raise SystemExit("烧录产物缺失。请先运行 build，再执行 deploy.py pack。")
    image_hash = checksum(image)
    if digest.read_text(encoding="ascii").split() != [image_hash, image.name]:
        raise SystemExit("烧录镜像的 SHA-256 校验失败。")
    info = run_tool("image-info", image)
    if "Chip ID: 9 (ESP32-S3)" not in info or "Flash size: 16MB" not in info:
        raise SystemExit("镜像芯片或 Flash 容量与 Stack-chan K151 不符。")
    with image.open("rb") as handle:
        handle.seek(0x8000)
        partition_magic = handle.read(2)
        handle.seek(0x10000)
        app_magic = handle.read(1)
    if partition_magic != b"\xaa\x50" or app_magic != b"\xe9":
        raise SystemExit("分区表或应用位置校验失败。")
    print(f"{image.name}: {image.stat().st_size:,} bytes, SHA-256 {image_hash}")
    return image


def backup(port):
    BACKUP_ROOT.mkdir(parents=True, exist_ok=True, mode=0o700)
    date = datetime.now().strftime("%Y%m%d-%H%M%S-")
    with tempfile.NamedTemporaryFile(prefix=f"before-leef-{date}", suffix=".partial",
                                     dir=BACKUP_ROOT, delete=False) as handle:
        path = Path(handle.name)
    final = path.with_suffix(".bin")
    try:
        run_tool("--port", port, "--baud", "921600", "--before", "no-reset", "--after", "no-reset",
                 "read-flash", "0", "0x1000000", path, on_device=True)
        if path.stat().st_size != FLASH_BYTES:
            raise SystemExit("原机 Flash 备份长度异常，已停止写入。")
        path.replace(final)
        final.with_suffix(".sha256").write_text(f"{checksum(final)}  {final.name}\n", encoding="ascii")
    finally:
        path.unlink(missing_ok=True)
    print(f"已备份整片 Flash 到 {final}", flush=True)


def verify_target(port):
    info = run_tool("--port", port, "--baud", "460800", "--after", "no-reset", "flash-id", on_device=True)
    if "Detected flash size: 16MB" not in info:
        raise SystemExit("设备 Flash 容量与已准备的 16 MB 目标不符。")
    pattern = r"(?im)\bMAC\s*:\s*([\da-f:]{17})"
    expected = re.search(pattern, DEVICE_LOG.read_text(errors="replace")) if DEVICE_LOG.is_file() else None
    connected = re.search(pattern, info)
    if not expected or not connected or expected[1].lower() != connected[1].lower():
        raise SystemExit("无法确认接入的是本机已有烧录记录的 StackChan，已停止写入。")


def flash(explicit, restore, output=OUTPUT):
    port = select_port(explicit)
    if port is None:
        raise SystemExit("没有找到唯一的 Espressif USB 设备。接上 Stack-chan，或用 --serial 指定端口。")
    if restore:
        image = restore.resolve()
        if image.stat().st_size != FLASH_BYTES:
            raise SystemExit("回滚需要同一台设备的 16 MiB 整片 Flash 备份。")
        sidecar = image.with_suffix(".sha256")
        if sidecar.is_file() and sidecar.read_text().split() != [checksum(image), image.name]:
            raise SystemExit("回滚镜像的 SHA-256 校验失败。")
    else:
        image = check(output)
    verify_target(port)
    backup(port)
    run_tool("--port", port, "--baud", "460800", "--before", "no-reset", "--after", "no-reset",
             "write-flash", "0x0", image, on_device=True)
    run_tool("--port", port, "--baud", "460800", "--before", "no-reset", "--after", "hard-reset",
             "verify-flash", "0x0", image, on_device=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=("pack", "check", "flash", "restore"))
    parser.add_argument("--serial", help="Explicit USB serial port for flash or restore.")
    parser.add_argument("--image", type=Path, help="Full snapshot from this device, for restore.")
    parser.add_argument("--release", choices=("camera-dialogue",), help="Select a staged LEEF release.")
    options = parser.parse_args()
    if (options.mode == "restore") != (options.image is not None):
        parser.error("restore requires --image; other modes use the LEEF release.")
    if options.mode == "restore" and options.release:
        parser.error("restore uses --image.")
    output = OUTPUT / options.release if options.release else OUTPUT
    os.umask(0o077)
    if options.mode == "pack":
        bundle(output)
    elif options.mode == "check":
        check(output)
    else:
        flash(options.serial, options.image, output)
