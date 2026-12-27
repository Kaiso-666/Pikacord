#!/usr/bin/env python3
"""Render the 128 px in-app icon from assets/logo.svg.

assets/logo.svg is the source of truth. Discord's icon slots tint the bitmap as a
monochrome mask, so the icon must be pure white with a transparent background and
the shape carried only by the alpha channel. The SVG is rendered at 8x with
cairosvg, then LANCZOS-downscaled to 128x128 for smooth edges.

Output: src/assets/icons/pikacord.png (128x128 RGBA, transparent background).
"""
import io
from pathlib import Path

import cairosvg
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SVG = ROOT / "assets/logo.svg"
OUT = ROOT / "src/assets/icons/pikacord.png"
SIZE = 128
FACTOR = 8  # supersample at 1024 px, then downscale

# cairosvg resolves fill="currentColor" to black; only the alpha channel is kept.
png_data = cairosvg.svg2png(
    open(SVG, "rb").read(),
    output_width=SIZE * FACTOR,
    output_height=SIZE * FACTOR,
)
rendered = Image.open(io.BytesIO(png_data)).convert("RGBA")
# Downscale only the alpha channel, then paint RGB pure white (independent of Pillow's
# premultiplied RGBA resize behaviour, which would zero the RGB of transparent pixels).
alpha = rendered.getchannel("A").resize((SIZE, SIZE), Image.Resampling.LANCZOS)
white = Image.new("L", (SIZE, SIZE), 255)
im = Image.merge("RGBA", (white, white, white, alpha))

assert im.size == (SIZE, SIZE) and im.mode == "RGBA", f"unexpected output {im.size} {im.mode}"

a = im.getchannel("A")
for x, y in ((0, 0), (SIZE - 1, 0), (0, SIZE - 1), (SIZE - 1, SIZE - 1)):
    assert a.getpixel((x, y)) == 0, f"corner ({x},{y}) must be transparent, got alpha {a.getpixel((x, y))}"

coverage = sum(a.histogram()[1:]) / (SIZE * SIZE)
assert 0.15 <= coverage <= 0.45, f"alpha coverage {coverage:.4f} outside 0.15..0.45"

# Measure the solid core (alpha >= 128) so the anti-aliased fringe does not skew the ratio.
core_bbox = a.point(lambda v: 255 if v >= 128 else 0).getbbox()
assert core_bbox, "rendered icon is empty"
ink_w, ink_h = core_bbox[2] - core_bbox[0], core_bbox[3] - core_bbox[1]
target_ar = 340 / 246  # source silhouette bbox
actual_ar = ink_w / ink_h
ar_diff = abs(actual_ar - target_ar) / target_ar * 100
assert ar_diff <= 4, f"ink aspect {actual_ar:.4f} differs {ar_diff:.2f}% from {target_ar:.4f}"

assert im.convert("RGB").getextrema() == ((255, 255), (255, 255), (255, 255)), "RGB must be pure white"

im.save(OUT, optimize=True)
print(f"wrote {OUT} {SIZE}x{SIZE} from {SVG} (coverage {coverage:.3f}, ink {ink_w}x{ink_h})")
