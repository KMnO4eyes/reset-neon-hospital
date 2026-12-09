"""Build the cyberpunk HUD frame assets (2x, transparent PNG), replicating the confirmed mockup:
bracket-only frames (no full outline), thick white line icons, light keycaps.

All frames are 9-slice friendly: keep `slice` >= bracket arm + inset.
Run:  python tools/build-hud-assets.py
"""
from __future__ import annotations

import math
import os

from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "src", "assets", "soup", "ui"))
os.makedirs(OUT, exist_ok=True)

SS = 2  # supersampling on top of the 2x output
CYAN = (150, 240, 255)
CYAN_HI = (220, 252, 255)
PINK = (255, 86, 128)
WHITE = (244, 250, 255)


def new(w: int, h: int) -> Image.Image:
    return Image.new("RGBA", (w * SS, h * SS), (0, 0, 0, 0))


def save(img: Image.Image, w: int, h: int, name: str) -> None:
    img.resize((w, h), Image.LANCZOS).save(os.path.join(OUT, name), optimize=True)
    print("wrote", name, w, h)


def glow(layer: Image.Image, color, radius: float, strength: float = 1.0) -> Image.Image:
    alpha = layer.split()[3].filter(ImageFilter.GaussianBlur(radius * SS))
    if strength != 1.0:
        alpha = alpha.point(lambda v: int(v * strength))
    out = Image.new("RGBA", layer.size, color + (0,))
    out.putalpha(alpha)
    return out


def panel_fill(img: Image.Image, fill, *, grid=True, highlight=36) -> None:
    """Dark translucent fill with a faint dot grid and a soft top highlight."""
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, img.width, img.height], fill=fill)
    if grid:
        step = 6 * SS
        for y in range(int(3 * SS), img.height, step):
            for x in range(int(3 * SS), img.width, step):
                d.point((x, y), fill=(170, 235, 255, 26))
    grad = Image.new("RGBA", img.size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    span = max(1, int(img.height * 0.45))
    for y in range(span):
        gd.line([(0, y), (img.width, y)], fill=(120, 230, 255, int(highlight * (1 - y / span))))
    img.alpha_composite(grad)


def brackets(img: Image.Image, w: int, h: int, inset: float, length: float, color, width: float = 3.0) -> None:
    """Four L-shaped corner brackets (the only outline the mockup frames have)."""
    d = ImageDraw.Draw(img)
    i, L, lw = inset * SS, length * SS, max(1, round(width * SS))
    W, H = w * SS, h * SS
    for (x, y, sx, sy) in ((i, i, 1, 1), (W - i, i, -1, 1), (i, H - i, 1, -1), (W - i, H - i, -1, -1)):
        d.line([(x, y), (x + sx * L, y)], fill=color + (255,), width=lw)
        d.line([(x, y), (x, y + sy * L)], fill=color + (255,), width=lw)


def bracket_frame(w: int, h: int, name: str, color, *, fill=(6, 12, 18, 178), arm=20.0, line=3.0,
                  glow_r=5.0, highlight=36) -> None:
    img = new(w, h)
    panel_fill(img, fill, highlight=highlight)
    strokes = new(w, h)
    brackets(strokes, w, h, inset=2.0, length=arm, color=color, width=line)
    img.alpha_composite(glow(strokes, color, glow_r, 0.75))
    img.alpha_composite(strokes)
    save(img, w, h, name)


def bracket_only(w: int, h: int, name: str, color, *, arm=16.0, line=2.0, alpha=190) -> None:
    img = new(w, h)
    strokes = new(w, h)
    brackets(strokes, w, h, inset=2.0, length=arm, color=color, width=line)
    a = strokes.split()[3].point(lambda v: int(v * alpha / 255))
    strokes.putalpha(a)
    img.alpha_composite(glow(strokes, color, 3.0, 0.5))
    img.alpha_composite(strokes)
    save(img, w, h, name)


def panel_frame(w: int, h: int, name: str) -> None:
    """Minimap frame: dark panel, chamfered top-right, faint outline + strong brackets."""
    img = new(w, h)
    W, H, c = w * SS, h * SS, 14 * SS
    pts = [(0, 0), (W - c, 0), (W, c), (W, H), (0, H)]
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).polygon(pts, fill=255)
    fill = new(w, h)
    panel_fill(fill, (6, 12, 18, 222))
    img.alpha_composite(fill)
    img.putalpha(mask)
    strokes = new(w, h)
    sd = ImageDraw.Draw(strokes)
    m = 1.0 * SS
    outline = [(m, m), (W - c, m), (W - m, c), (W - m, H - m), (m, H - m), (m, m)]
    sd.line(outline, fill=CYAN + (90,), width=max(1, int(1.2 * SS)), joint="curve")
    brackets(strokes, w, h, inset=2.0, length=30, color=CYAN, width=3.0)
    img.alpha_composite(glow(strokes, CYAN, 6.0, 0.7))
    img.alpha_composite(strokes)
    save(img, w, h, name)


def keycap(w: int, h: int, name: str) -> None:
    img = new(w, h)
    S = SS
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, w * S - 1, h * S - 1], radius=6 * S, fill=(12, 30, 38, 205))
    strokes = new(w, h)
    ImageDraw.Draw(strokes).rounded_rectangle([1.2 * S, 1.2 * S, w * S - 1.2 * S - 1, h * S - 1.2 * S - 1],
                                              radius=5.5 * S, outline=(214, 240, 248, 225), width=max(1, round(2 * S)))
    img.alpha_composite(glow(strokes, CYAN, 2.5, 0.45))
    img.alpha_composite(strokes)
    save(img, w, h, name)


def ring(size: int, name: str, *, outer=0.5, inner=0.0, dashes=True, arcs=False, fill_alpha=150) -> None:
    img = new(size, size)
    d = ImageDraw.Draw(img)
    S = size * SS
    c = S / 2
    if fill_alpha:
        d.ellipse([0, 0, S, S], fill=(6, 16, 26, fill_alpha))
    strokes = new(size, size)
    sd = ImageDraw.Draw(strokes)
    pad = 1.5 * SS
    sd.ellipse([pad, pad, S - pad, S - pad], outline=CYAN + (int(255 * outer),), width=int(1.5 * SS))
    if inner:
        r = S / 2 * inner
        sd.ellipse([c - r, c - r, c + r, c + r], outline=CYAN + (120,), width=int(1.2 * SS))
    if dashes:
        for i in range(36):
            a = i * math.pi / 18
            r1, r2 = S / 2 - 7 * SS, S / 2 - 10 * SS
            sd.line([(c + math.cos(a) * r1, c + math.sin(a) * r1), (c + math.cos(a) * r2, c + math.sin(a) * r2)],
                    fill=CYAN + (110,), width=max(1, int(SS)))
    if arcs:
        r = S / 2 - 4 * SS
        sd.arc([c - r, c - r, c + r, c + r], start=200, end=330, fill=CYAN_HI + (255,), width=int(2.5 * SS))
        sd.arc([c - r, c - r, c + r, c + r], start=340, end=40, fill=PINK + (255,), width=int(2.5 * SS))
        sd.arc([c - r, c - r, c + r, c + r], start=60, end=180, fill=CYAN + (120,), width=int(1.5 * SS))
    img.alpha_composite(glow(strokes, CYAN, 6, 0.9))
    img.alpha_composite(strokes)
    save(img, size, size, name)


def knob(size: int, name: str) -> None:
    img = new(size, size)
    S = size * SS
    d = ImageDraw.Draw(img)
    d.ellipse([0, 0, S, S], fill=(10, 30, 40, 230))
    strokes = new(size, size)
    ImageDraw.Draw(strokes).ellipse([1.5 * SS, 1.5 * SS, S - 1.5 * SS, S - 1.5 * SS], outline=CYAN + (230,), width=int(1.5 * SS))
    img.alpha_composite(glow(strokes, CYAN, 4, 0.8))
    img.alpha_composite(strokes)
    save(img, size, size, name)


def hatch(size: int, name: str) -> None:
    """Diagonal-striped square (map resize handle / footer mark)."""
    img = new(size, size)
    S = size * SS
    stripes = new(size, size)
    sd = ImageDraw.Draw(stripes)
    for i in range(-size * 2, size * 3, 6):
        sd.line([(i * SS, S), ((i + size) * SS, 0)], fill=CYAN + (215,), width=int(3 * SS))
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([1 * SS, 1 * SS, S - 1 * SS, S - 1 * SS], radius=4 * SS, fill=255)
    stripes.putalpha(Image.composite(stripes.split()[3], Image.new("L", img.size, 0), mask))
    img.alpha_composite(stripes)
    border = new(size, size)
    ImageDraw.Draw(border).rounded_rectangle([1 * SS, 1 * SS, S - 1 * SS, S - 1 * SS], radius=4 * SS,
                                             outline=CYAN_HI + (230,), width=max(1, round(1.2 * SS)))
    img.alpha_composite(border)
    save(img, size, size, name)


# ---------------------------------------------------------------- icons
class Pen:
    """Draw in a css-px coordinate space; output is 2x."""

    def __init__(self, w: int, h: int):
        self.w, self.h = w, h
        self.k = 2 * SS  # css px -> draw px
        self.img = Image.new("RGBA", (w * self.k, h * self.k), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.img)

    def L(self, pts, w=2.4, col=WHITE):
        self.d.line([(x * self.k, y * self.k) for x, y in pts], fill=col + (255,), width=max(1, round(w * self.k)), joint="curve")

    def R(self, x0, y0, x1, y1, r=2, w=2.4, col=WHITE, fill=None):
        self.d.rounded_rectangle([x0 * self.k, y0 * self.k, x1 * self.k, y1 * self.k], radius=r * self.k,
                                 outline=None if fill else col + (255,), width=max(1, round(w * self.k)),
                                 fill=(fill + (255,)) if fill else None)

    def A(self, x0, y0, x1, y1, start, end, w=2.4, col=WHITE):
        self.d.arc([x0 * self.k, y0 * self.k, x1 * self.k, y1 * self.k], start=start, end=end, fill=col + (255,), width=max(1, round(w * self.k)))

    def C(self, cx, cy, r, w=2.4, col=WHITE, fill=None):
        self.d.ellipse([(cx - r) * self.k, (cy - r) * self.k, (cx + r) * self.k, (cy + r) * self.k],
                       outline=None if fill else col + (255,), width=max(1, round(w * self.k)), fill=(fill + (255,)) if fill else None)

    def save(self, name: str, tint=CYAN, glow_strength=0.55):
        out = Image.new("RGBA", self.img.size, (0, 0, 0, 0))
        out.alpha_composite(glow(self.img, tint, 3.0, glow_strength))
        out.alpha_composite(self.img)
        save(out, self.w * 2, self.h * 2, name)


def icon(name: str) -> None:
    p = Pen(36, 36)
    if name == "board":  # document with three lines
        p.R(7, 4, 29, 32, r=2)
        p.L([(12, 11), (24, 11)])
        p.L([(12, 17), (24, 17)])
        p.L([(12, 23), (19, 23)])
    elif name == "bag":  # handbag
        p.A(12, 3, 24, 17, 180, 360)
        p.R(7, 13, 29, 33, r=5)
        for x in range(10, 26, 6):
            p.L([(x, 19.5), (x + 3, 19.5)], 1.8)
    elif name == "truth":  # solid pink padlock
        p.A(12, 3, 24, 19, 180, 360, w=3.4, col=PINK)
        p.R(8, 15, 28, 33, r=3, fill=(236, 72, 112))
        p.C(18, 22.5, 2.6, fill=(10, 16, 22))
        p.R(16.6, 24, 19.4, 28.5, r=1, fill=(10, 16, 22))
    elif name == "settings":  # gear
        cx = cy = 18
        for i in range(8):
            a = i * math.pi / 4 + math.pi / 8
            p.L([(cx + math.cos(a) * 9.5, cy + math.sin(a) * 9.5), (cx + math.cos(a) * 13.5, cy + math.sin(a) * 13.5)], 4.2)
        p.C(cx, cy, 9.5, 2.6)
        p.C(cx, cy, 3.8, 2.2)
    elif name == "lobby":  # hall: roof, cyan columns, base
        p.L([(4, 17), (18, 5), (32, 17)], 2.6)
        p.L([(6, 33), (30, 33)], 2.6)
        p.L([(7, 20), (29, 20)], 2.2)
        for x in (11, 16, 21, 26):
            p.L([(x, 21.5), (x, 31)], 3.2, (200, 246, 255))
    elif name == "arrow":  # long left arrow (leave button)
        p = Pen(32, 16)
        p.L([(29, 8), (4, 8)], 2.4, CYAN_HI)
        p.L([(11, 2), (4, 8), (11, 14)], 2.4, CYAN_HI)
    elif name == "mouse":
        p = Pen(14, 22)
        p.R(2, 2, 12, 21, r=5, w=1.8)
        p.L([(7, 4.5), (7, 9)], 1.6)
    elif name == "arrows":  # arrow-key cluster
        p = Pen(36, 26)
        def key(x, y, glyph):
            p.R(x, y, x + 11, y + 10, r=2, w=1.6, col=(214, 240, 248))
            gx, gy = x + 5.5, y + 5
            if glyph == "^":
                p.L([(gx - 2.2, gy + 1.4), (gx, gy - 1.4), (gx + 2.2, gy + 1.4)], 1.5)
            elif glyph == "v":
                p.L([(gx - 2.2, gy - 1.4), (gx, gy + 1.4), (gx + 2.2, gy - 1.4)], 1.5)
            elif glyph == "<":
                p.L([(gx + 1.4, gy - 2.2), (gx - 1.4, gy), (gx + 1.4, gy + 2.2)], 1.5)
            else:
                p.L([(gx - 1.4, gy - 2.2), (gx + 1.4, gy), (gx - 1.4, gy + 2.2)], 1.5)
        key(12.5, 0, "^")
        key(0, 15, "<")
        key(12.5, 15, "v")
        key(25, 15, ">")
    p.save(f"ico-{name}.png", tint=PINK if name == "truth" else CYAN,
           glow_strength=0.8 if name == "truth" else 0.55)


if __name__ == "__main__":
    bracket_frame(120, 112, "frame-btn.png", CYAN)
    bracket_frame(120, 112, "frame-btn-active.png", CYAN_HI, fill=(14, 34, 44, 200), highlight=60, glow_r=7)
    bracket_frame(120, 112, "frame-btn-lock.png", PINK, fill=(26, 10, 18, 185), glow_r=6)
    bracket_frame(120, 112, "frame-btn-loc.png", CYAN, fill=(6, 12, 18, 195), arm=22, glow_r=7, highlight=50)
    bracket_frame(200, 104, "frame-pill.png", CYAN, arm=18, glow_r=6)
    panel_frame(240, 180, "frame-panel.png")
    bracket_only(120, 112, "frame-inner.png", CYAN, arm=14, line=2.0, alpha=215)
    keycap(48, 48, "keycap.png")
    ring(150, "joystick.png", outer=0.75, inner=0.0, dashes=True, fill_alpha=120)
    knob(60, "joystick-knob.png")
    ring(90, "actbtn.png", outer=0.9, inner=0.82, dashes=False, arcs=True, fill_alpha=170)
    hatch(24, "map-resize.png")
    for n in ("board", "bag", "truth", "settings", "lobby", "arrow", "mouse", "arrows"):
        icon(n)
