"""Prepare the original ESP-Mosaico source with the LEEF USB voice changes."""

import argparse
import hashlib
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile


HERE = Path(__file__).resolve().parent
ARCHIVE = HERE.parents[1] / ".incoming/2026-12-05/LEEF-Windows-x64-20261205.zip"
ARCHIVE_SHA256 = "7e92046655007a6eb482f23a390b40a921aa04fdb5175889bb5b84a9355391a7"
PREFIX = "LEEF/leef-mosaico/"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path, help="A new directory for the prepared source")
    parser.add_argument("--archive", type=Path, default=ARCHIVE)
    args = parser.parse_args()
    destination = args.destination.resolve()
    if destination.exists():
        parser.error("请选择尚未创建的输出目录")
    with args.archive.open("rb") as handle:
        if hashlib.file_digest(handle, "sha256").hexdigest() != ARCHIVE_SHA256:
            parser.error("原版 Windows 交付包 SHA-256 校验失败")

    with ZipFile(args.archive) as archive:
        members = [name for name in archive.namelist() if name.startswith(PREFIX)]
        archive.extractall(destination, members)

    workspace = destination / PREFIX
    firmware = HERE / "firmware"
    subprocess.run(["git", "apply", "--ignore-space-change", str(firmware / "changes.patch")],
                   cwd=workspace, check=True)
    voice = workspace / "projects/leef_avatar/components/app_voice"
    for filename in ("moss_usb.c", "moss_usb.h"):
        shutil.copyfile(firmware / filename, voice / filename)
    print(workspace)


if __name__ == "__main__":
    main()
