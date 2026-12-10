"""Generate the app icons in public/icons. Run: python3 tools/make-icons.py

Two kinds of icon:
  - "any":      rounded square, transparent corners. Shown as-is.
  - "maskable": full-bleed square. The OS crops it to its own shape
                (circle, squircle...), so the artwork must stay inside the
                central "safe zone" (a circle 80% of the icon's width).
"""
from pathlib import Path
from PIL import Image, ImageDraw

GREEN = (47, 111, 79, 255)
WHITE = (255, 255, 255, 255)
OUT = Path(__file__).resolve().parent.parent / "public" / "icons"
OUT.mkdir(parents=True, exist_ok=True)

def glyph(draw, size, scale):
    """A note page with three lines, centred, `scale` = fraction of icon width."""
    w = size * scale
    h = w * 1.25
    x0, y0 = (size - w) / 2, (size - h) / 2
    draw.rounded_rectangle([x0, y0, x0 + w, y0 + h], radius=w * 0.1, fill=WHITE)
    lw = max(2, int(w * 0.07))
    for i in range(3):
        y = y0 + h * (0.3 + i * 0.2)
        right = x0 + w * (0.82 if i < 2 else 0.6)
        draw.line([x0 + w * 0.18, y, right, y], fill=GREEN, width=lw)

def make(size, maskable):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    if maskable:
        d.rectangle([0, 0, size, size], fill=GREEN)
        glyph(d, size, 0.36)   # well inside the 80% safe zone
    else:
        d.rounded_rectangle([0, 0, size - 1, size - 1], radius=size * 0.22, fill=GREEN)
        glyph(d, size, 0.46)
    return img

for s in (192, 512):
    make(s, False).save(OUT / f"icon-{s}.png")
    make(s, True).save(OUT / f"maskable-{s}.png")
make(180, True).convert("RGB").save(OUT / "apple-touch-icon.png")  # iOS: opaque, no transparency
print("icons written to", OUT)
