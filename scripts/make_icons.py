#!/usr/bin/env python3
"""Generate the extension's pushpin icons (16/48/128 px PNGs) using only the standard library.

Usage: python3 scripts/make_icons.py
"""
import math
import struct
import zlib
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "icons"
COLOR = (111, 149, 255)  # matches --accent in theme.css
ANGLE = math.radians(45)  # tilt the pin so the head points to the upper right


def rounded_rect(x, y, x0, y0, x1, y1, r):
    if not (x0 <= x <= x1 and y0 <= y <= y1):
        return False
    cx = min(max(x, x0 + r), x1 - r)
    cy = min(max(y, y0 + r), y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def in_pin(x, y):
    """Upright pushpin, needle pointing down, in coordinates spanning [-0.5, 0.5]."""
    if rounded_rect(x, y, -0.20, -0.42, 0.20, -0.31, 0.05):  # head cap
        return True
    if rounded_rect(x, y, -0.12, -0.33, 0.12, -0.04, 0.0):  # body
        return True
    if rounded_rect(x, y, -0.27, -0.06, 0.27, 0.06, 0.05):  # collar
        return True
    if 0.06 <= y <= 0.46:  # needle, tapering to a point
        half_width = 0.04 * (1 - (y - 0.06) / 0.40) + 0.008
        return abs(x) <= half_width
    return False


def coverage(px, py, size, samples):
    """Fraction of the pixel covered by the (rotated) pin, via supersampling."""
    hits = 0
    cos_a, sin_a = math.cos(-ANGLE), math.sin(-ANGLE)
    for sy in range(samples):
        for sx in range(samples):
            x = (px + (sx + 0.5) / samples) / size - 0.5
            y = (py + (sy + 0.5) / samples) / size - 0.5
            # Rotate the sample point back into the upright pin's frame.
            rx, ry = x * cos_a - y * sin_a, x * sin_a + y * cos_a
            hits += in_pin(rx, ry)
    return hits / (samples * samples)


def png(size, pixels):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = b"".join(b"\x00" + bytes(row) for row in pixels)  # filter byte 0 per scanline
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)  # 8-bit RGBA
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b"")


def render(size):
    samples = 8 if size <= 16 else 4
    rows = []
    for py in range(size):
        row = []
        for px in range(size):
            alpha = round(255 * coverage(px, py, size, samples))
            row.extend((*COLOR, alpha))
        rows.append(row)
    return png(size, rows)


if __name__ == "__main__":
    OUT_DIR.mkdir(exist_ok=True)
    for size in (16, 48, 128):
        path = OUT_DIR / f"icon{size}.png"
        path.write_bytes(render(size))
        print(f"wrote {path}")
