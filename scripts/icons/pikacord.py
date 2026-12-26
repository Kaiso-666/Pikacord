#!/usr/bin/env python3
"""Derive the 64 px app icon from assets/icon.png (512 px master, hand-made).

assets/icon.png is the source of truth and is never written here.
Output: src/assets/icons/pikacord.png (64x64 RGBA, LANCZOS).
"""
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "assets/icon.png"
OUT = ROOT / "src/assets/icons/pikacord.png"
SIZE = 64

im = Image.open(SRC).convert("RGBA")
assert im.size[0] == im.size[1], f"icon must be square, got {im.size}"
im.resize((SIZE, SIZE), Image.Resampling.LANCZOS).save(OUT, optimize=True)
print(f"wrote {OUT} {SIZE}x{SIZE} from {SRC} {im.size}")
