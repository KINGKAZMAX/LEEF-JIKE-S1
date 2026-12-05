import argparse
import json
import shutil
from pathlib import Path


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Prepare the Worker config for a staged LEEF website.")
    parser.add_argument("release", type=Path, help="Directory containing the public assets subdirectory")
    release = parser.parse_args().release
    source = Path(__file__).resolve().parent
    config = json.loads((source / "wrangler.json").read_text(encoding="utf-8"))
    videos = {
        route: (release / "assets" / route.lstrip("/")).stat().st_size
        for route in config["assets"]["run_worker_first"]
        if route.endswith(".mp4")
    }
    config.setdefault("vars", {})["VIDEO_BYTES"] = videos
    for module in ("video-range.mjs", "voice.mjs"):
        shutil.copy2(source / module, release / module)
    (release / "wrangler.json").write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
