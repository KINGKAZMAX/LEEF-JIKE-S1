"""Render the purple, eye-free orb layers used by the device UI."""

from math import exp, hypot, sin
from pathlib import Path

from PIL import Image


ASSETS = Path(__file__).resolve().parents[1] / "components/app_hello/ui/assets"


def render(size: int, brightness: float, output: Path) -> None:
    image = Image.new("RGBA", (size, size))
    pixels = image.load()
    center = (size - 1) / 2
    radius = size * 0.445
    for y in range(size):
        for x in range(size):
            nx = (x - center) / radius
            ny = (y - center) / radius
            r = hypot(nx, ny)
            halo = 0.12 * exp(-((r - 0.99) / 0.095) ** 2)
            alpha = max(0.0, min(1.0, (1.01 - r) * 32))
            if alpha == 0 and halo < 0.005:
                continue
            edge = max(0.0, min(1.0, r ** 1.7))
            light = 0.37 * exp(-(((nx + 0.36) / 0.38) ** 2 + ((ny + 0.45) / 0.4) ** 2))
            shade = 0.16 * exp(-(((nx - 0.32) / 0.7) ** 2 + ((ny - 0.38) / 0.55) ** 2))
            grain = 0.012 * sin(x * 0.73 + y * 1.21) * sin(y * 0.47 - x * 0.38)
            t = max(0.0, min(1.0, 0.22 + edge * 0.56 + light - shade + grain))
            base = (65, 12, 122)
            rim = (209, 153, 255)
            rgb = tuple(int((base[i] * (1 - t) + rim[i] * t) * brightness) for i in range(3))
            pixels[x, y] = (*rgb, int(min(1.0, alpha + halo) * 255))
    image.save(output)


def main() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    render(260, 1.0, ASSETS / "orb_open.png")
    render(260, 0.52, ASSETS / "orb_sleep.png")
    render(300, 1.1, ASSETS / "orb_large.png")


if __name__ == "__main__":
    main()
