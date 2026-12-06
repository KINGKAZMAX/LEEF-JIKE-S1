<div align="center">

<img src="docs/readme/cover.png" alt="LEEF cover" width="100%" />

# LEEF — Desktop File Intelligent Assistant (LEEF-桌面文件智能管理助手)

**Point at a file, pick up where you left off.**

A desk-side file assistant · Tongji University Jike Hackathon S1 (2026)

[中文](README.md)

</div>

<p align="center"><img src="docs/readme/demo-pitch.gif" width="80%" /></p>

**[Live Demo](https://kingkazmax.github.io/LEEF-JIKE-S1/)** · [Full demo video (MP4)](pitch/video/LEEF-Web全功能演示.mp4)

## Overview

LEEF is a desk-side work-context memory device built for the track "Brain-inspired Memory and Personal Intelligent Terminals". The user explicitly selects a sample file; LEEF extracts its prior context (task, progress, next step) with line-number citations, shows related resources on the device, and restores pre-approved files or URLs on the computer after a physical key press.

## Key ideas

- **Context extraction** returns `task`, `progress`, `next_step`, each with a source `line` and a verbatim `quote`; otherwise "insufficient evidence".
- **Citation check**: every quote must appear verbatim on the cited line before anything is saved.
- **Physical confirmation**: a restore action is bound to one identified device, task, checklist and session, and only a fresh key event authorizes it.
- **Controlled restore**: only allow-listed canonical paths or full HTTPS URLs; symlinks, junctions and path escapes are rejected.
- **Privacy boundary**: only a user-approved snippet of at most 32 lines / 8 KiB is sent; credentials never appear in the page, firmware or logs.

Windows runtime, ESP board integration, online extraction and key-confirmed restore are **pending bench validation**. The web demo uses sample data only.

## Quick start (web preview)

```bash
python3 -m http.server 8765 --bind 127.0.0.1 --directory web
```

Open <http://127.0.0.1:8765/>.

## License

To be determined. All rights reserved until a license is chosen.
