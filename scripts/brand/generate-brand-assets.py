#!/usr/bin/env python3
"""Generates the whole BD Admission identity family from ONE geometry definition, so every surface is the same mark.

  python3 scripts/brand/generate-brand-assets.py                              # writes assets/brand/*
  python3 scripts/brand/generate-brand-assets.py --preview /tmp/preview.png   # also writes a contact sheet (not committed)

Concept: "Open book + rising beacon". Two symmetric pages (knowledge) and one tall four-point spark rising from the spine (progress /
the moment a student gets ahead). Flat colour, no gradients inside the mark, so it stays crisp from 24 px to 1024 px.

Variants (same shapes, different ink):
  light : navy page + emerald page + gold spark  -> light surfaces, launcher icon, light splash
  dark  : white page + mint page + gold spark    -> dark surfaces, dark splash
  mono  : one opaque colour                      -> Android 13+ themed (monochrome) icon layer

Surfaces: launcher icon (white-led plate), Android adaptive foreground (inside the 66dp safe zone of the 108dp canvas), monochrome
layer, light/dark splash lockup (mark + brand name), light/dark in-app mark, and the editable SVG masters. Requires Pillow and
the installed Fraunces font package.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "assets" / "brand"
WORDMARK = json.loads((ROOT / "brand.config.json").read_text(encoding="utf-8"))["name"]
# Same display face as the name on the setup screen. Needs `pnpm install` once.
WORDMARK_FONT = ROOT / "node_modules" / "@expo-google-fonts" / "fraunces" / "700Bold" / "Fraunces_700Bold.ttf"

# Splash lockup geometry in dp. app.config.js shows the 1024 px image SPLASH_WIDTH_DP wide on a 288 dp canvas, and
# Android 12+ clips that canvas to a circle of 192 dp diameter, so mark + name must stay inside a 96 dp radius.
SPLASH_WIDTH_DP = 196  # keep equal to `imageWidth` in app.config.js
LOCKUP_MARK_DP = 92  # larger side of the mark
LOCKUP_GAP_DP = 15
LOCKUP_TEXT_MAX_WIDTH_DP = 128
LOCKUP_TEXT_MAX_SIZE_DP = 22
SS = 4  # supersampling factor for anti-aliasing

# Palette: brand.config.json anchors. Dark-variant inks are chosen for >= 4.5:1 on the dark surfaces #0E1722 / #162131.
NAVY, EMERALD, GOLD = "#14243A", "#16866A", "#E8AB35"
D_PAGE_A, D_PAGE_B, D_GOLD = "#FFFFFF", "#5FD0AA", "#F6C65B"
PLATE_TOP, PLATE_BOTTOM, ADAPTIVE_BG = "#FFFFFF", "#E9F0F7", "#F4F7FB"

VARIANTS = {
    "light": {"left": NAVY, "right": EMERALD, "spark": GOLD, "text": NAVY},
    "dark": {"left": D_PAGE_A, "right": D_PAGE_B, "spark": D_GOLD, "text": D_PAGE_A},
    "mono": {"left": "#000000", "right": "#000000", "spark": "#000000"},
}

Pt = tuple[float, float]
Seg = tuple


def _unit(a: Pt, b: Pt) -> Pt:
    dx, dy = b[0] - a[0], b[1] - a[1]
    n = math.hypot(dx, dy) or 1.0
    return dx / n, dy / n


def _mv(p: Pt, d: Pt, k: float) -> Pt:
    return p[0] + d[0] * k, p[1] + d[1] * k


def page(mirror: bool, r: float = 24.0) -> list[Seg]:
    """One page: straight outer + spine edges, gently curved top/bottom, four softly rounded corners (design units, 1024 canvas)."""
    A, B, C, D = (188, 400), (500, 455), (500, 705), (188, 650)
    c1, c2, c3, c4 = (300, 372), (420, 392), (420, 642), (300, 622)
    # (corner, direction of travel into it, direction of travel out of it), clockwise A -> B -> C -> D
    corners = [
        (A, (0, -1), _unit(A, c1)),
        (B, _unit(c2, B), (0, 1)),
        (C, (0, 1), _unit(C, c3)),
        (D, _unit(c4, D), (0, -1)),
    ]
    s = [(_mv(X, din, -r), X, _mv(X, dout, r)) for X, din, dout in corners]  # (fillet start, corner, fillet end)
    segs: list[Seg] = [("M", s[0][0]), ("Q", s[0][1], s[0][2])]
    segs += [("C", c1, c2, s[1][0]), ("Q", s[1][1], s[1][2])]
    segs += [("L", s[2][0]), ("Q", s[2][1], s[2][2])]
    segs += [("C", c3, c4, s[3][0]), ("Q", s[3][1], s[3][2])]
    segs += [("L", s[0][0]), ("Z",)]
    if mirror:
        segs = [tuple(((1024 - e[0], e[1]) if isinstance(e, tuple) else e) for e in seg) for seg in segs]
    return segs


def spark(cx: float, cy: float, rx: float, ry: float, k: float = 0.10) -> list[Seg]:
    """Four-point star with concave sides, taller than wide (a rising beacon rather than a generic sparkle)."""
    qx, qy = rx * k, ry * k
    return [
        ("M", (cx, cy - ry)), ("Q", (cx + qx, cy - qy), (cx + rx, cy)), ("Q", (cx + qx, cy + qy), (cx, cy + ry)),
        ("Q", (cx - qx, cy + qy), (cx - rx, cy)), ("Q", (cx - qx, cy - qy), (cx, cy - ry)), ("Z",),
    ]


SHAPES = {  # insertion order = z order
    "left": page(False),
    "right": page(True),
    "spark": spark(512, 262, 104, 150),
}


def flatten(segs: list[Seg], steps: int = 40) -> list[Pt]:
    pts: list[Pt] = []
    cur: Pt = (0, 0)
    for seg in segs:
        op = seg[0]
        if op in ("M", "L"):
            cur = seg[1]
            pts.append(cur)
        elif op == "Q":
            c, e = seg[1], seg[2]
            for i in range(1, steps + 1):
                t = i / steps
                u = 1 - t
                pts.append((u * u * cur[0] + 2 * u * t * c[0] + t * t * e[0], u * u * cur[1] + 2 * u * t * c[1] + t * t * e[1]))
            cur = e
        elif op == "C":
            c1, c2, e = seg[1], seg[2], seg[3]
            for i in range(1, steps + 1):
                t = i / steps
                u = 1 - t
                pts.append((u**3 * cur[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t**3 * e[0],
                            u**3 * cur[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t**3 * e[1]))
            cur = e
    return pts


def _bbox() -> tuple[float, float, float, float]:
    xs, ys = [], []
    for segs in SHAPES.values():
        for x, y in flatten(segs):
            xs.append(x)
            ys.append(y)
    return min(xs), min(ys), max(xs), max(ys)


BBOX = _bbox()
CX, CY = (BBOX[0] + BBOX[2]) / 2, (BBOX[1] + BBOX[3]) / 2
BW, BH = BBOX[2] - BBOX[0], BBOX[3] - BBOX[1]


def d_attr(segs: list[Seg]) -> str:
    def f(p: Pt) -> str:
        return f"{p[0]:.1f} {p[1]:.1f}"
    return " ".join("Z" if s[0] == "Z" else s[0] + " ".join(f(p) for p in s[1:]) for s in segs)


def draw_mark(canvas: int, scale: float, variant: str) -> Image.Image:
    """Transparent RGBA canvas with the mark centred (bbox centre -> canvas centre) at `scale` x design size."""
    big = canvas * SS
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    ink = VARIANTS[variant]
    for name, segs in SHAPES.items():
        pts = [((x - CX) * scale * SS + big / 2, (y - CY) * scale * SS + big / 2) for x, y in flatten(segs)]
        layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
        ImageDraw.Draw(layer).polygon(pts, fill=ink[name])
        img = Image.alpha_composite(img, layer)
    return img.resize((canvas, canvas), Image.LANCZOS)


def fit_scale(canvas: int, fraction: float) -> float:
    """Scale so the mark's larger side occupies `fraction` of the canvas."""
    return canvas * fraction / max(BW, BH)


def splash_lockup(variant: str, canvas: int = 1024) -> Image.Image:
    """The mark with the brand name under it, centred as one block: the system splash has no text slot, so the name is artwork."""
    px = canvas / SPLASH_WIDTH_DP * SS  # supersampled pixels per dp
    big = canvas * SS
    size = LOCKUP_TEXT_MAX_SIZE_DP * px
    while True:
        font = ImageFont.truetype(str(WORDMARK_FONT), round(size))
        left, top, right, bottom = font.getbbox(WORDMARK)
        if right - left <= LOCKUP_TEXT_MAX_WIDTH_DP * px:
            break
        size *= 0.97

    scale = LOCKUP_MARK_DP * px / max(BW, BH)
    mark_h, text_h, gap = BH * scale, bottom - top, LOCKUP_GAP_DP * px
    y0 = (big - (mark_h + gap + text_h)) / 2

    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    ink = VARIANTS[variant]
    for name, segs in SHAPES.items():
        pts = [((x - CX) * scale + big / 2, (y - BBOX[1]) * scale + y0) for x, y in flatten(segs)]
        layer = Image.new("RGBA", (big, big), (0, 0, 0, 0))
        ImageDraw.Draw(layer).polygon(pts, fill=ink[name])
        img = Image.alpha_composite(img, layer)
    ImageDraw.Draw(img).text(((big - (right - left)) / 2 - left, y0 + mark_h + gap - top), WORDMARK, font=font, fill=ink["text"])
    return img.resize((canvas, canvas), Image.LANCZOS)


def _rgb(hex_: str) -> tuple[int, int, int]:
    return tuple(int(hex_[i:i + 2], 16) for i in (1, 3, 5))  # type: ignore[return-value]


def plate(canvas: int) -> Image.Image:
    """Launcher plate: white-led with a barely-there vertical shade so the icon keeps an edge on white wallpapers."""
    top, bottom = _rgb(PLATE_TOP), _rgb(PLATE_BOTTOM)
    col = Image.new("RGB", (1, canvas))
    for y in range(canvas):
        t = (y / (canvas - 1)) ** 1.4
        col.putpixel((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    return col.resize((canvas, canvas)).convert("RGBA")


def svg(variant: str, title: str) -> str:
    ink = VARIANTS[variant]
    pad = 36
    vb = f"{BBOX[0] - pad:.0f} {BBOX[1] - pad:.0f} {BW + 2 * pad:.0f} {BH + 2 * pad:.0f}"
    paths = "\n".join(f'  <path fill="{ink[n]}" d="{d_attr(s)}"/>' for n, s in SHAPES.items())
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-labelledby="t">\n  <title id="t">{title}</title>\n{paths}\n</svg>\n'


def _mask(shape: str, size: int) -> Image.Image:
    m = Image.new("L", (size, size), 0)
    d = ImageDraw.Draw(m)
    if shape == "circle":
        d.ellipse((0, 0, size - 1, size - 1), fill=255)
    elif shape == "rounded":
        d.rounded_rectangle((0, 0, size - 1, size - 1), radius=int(size * 0.28), fill=255)
    else:
        d.rectangle((0, 0, size - 1, size - 1), fill=255)
    return m


def preview(made: dict[str, Image.Image], path: Path) -> None:
    sheet = Image.new("RGB", (1600, 1000), "#8A8F98")
    # Row 1: Android adaptive icon under three OEM masks, plus the full launcher plate.
    x = 20
    for shape in ("circle", "rounded", "square"):
        ic = Image.alpha_composite(Image.new("RGBA", (1024, 1024), ADAPTIVE_BG), made["adaptive-icon.png"].convert("RGBA"))
        ic.putalpha(_mask(shape, 1024))
        sheet.paste(Image.alpha_composite(Image.new("RGBA", (1024, 1024), "#8A8F98"), ic).resize((300, 300), Image.LANCZOS).convert("RGB"), (x, 20))
        x += 320
    full = made["app-icon.png"].convert("RGBA")
    full.putalpha(_mask("rounded", 1024))
    sheet.paste(Image.alpha_composite(Image.new("RGBA", (1024, 1024), "#8A8F98"), full).resize((300, 300), Image.LANCZOS).convert("RGB"), (980, 20))
    # Row 2-5: in-app marks at display sizes on the four real surfaces.
    y = 360
    for bg, key in (("#F5F7FA", "logo-mark.png"), ("#FFFFFF", "logo-mark.png"), ("#0E1722", "logo-mark-dark.png"), ("#162131", "logo-mark-dark.png")):
        ImageDraw.Draw(sheet).rectangle((20, y, 760, y + 150), fill=bg)
        xx = 40
        for sz in (128, 64, 44, 28):
            tile = Image.alpha_composite(Image.new("RGBA", (sz, sz), bg), made[key].resize((sz, sz), Image.LANCZOS))
            sheet.paste(tile.convert("RGB"), (xx, y + (150 - sz) // 2))
            xx += sz + 40
        y += 160
    # Splash (light/dark) and the monochrome themed-icon layer.
    for i, (key, bg) in enumerate((("splash-icon.png", "#F5F7FA"), ("splash-icon-dark.png", "#0E1722"))):
        sheet.paste(Image.alpha_composite(Image.new("RGBA", (300, 300), bg), made[key].resize((300, 300), Image.LANCZOS)).convert("RGB"), (800 + i * 320, 360))
    mono = made["adaptive-monochrome.png"].resize((300, 300), Image.LANCZOS)
    tint = Image.new("RGBA", (300, 300), "#2A3A52")
    tint.putalpha(mono.split()[3])
    themed = Image.alpha_composite(Image.new("RGBA", (300, 300), "#C7D6EA"), tint)
    sheet.paste(themed.convert("RGB"), (800, 680))
    sheet.save(path)


def build(preview_path: Path | None) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    made: dict[str, Image.Image] = {}

    # Launcher / store icon: white-led plate + light mark.
    made["app-icon.png"] = Image.alpha_composite(plate(1024), draw_mark(1024, fit_scale(1024, 0.64), "light")).convert("RGB")
    # Android adaptive foreground / monochrome: the 66dp safe zone is 61% of the 108dp canvas -> larger side <= 56%.
    made["adaptive-icon.png"] = draw_mark(1024, fit_scale(1024, 0.56), "light")
    made["adaptive-monochrome.png"] = draw_mark(1024, fit_scale(1024, 0.56), "mono")
    # Splash lockup (mark + name) per theme.
    made["splash-icon.png"] = splash_lockup("light")
    made["splash-icon-dark.png"] = splash_lockup("dark")
    # In-app marks: tight, 512 px, one per theme. Used at ~28-68 px, so they carry only large shapes.
    made["logo-mark.png"] = draw_mark(512, fit_scale(512, 0.92), "light")
    made["logo-mark-dark.png"] = draw_mark(512, fit_scale(512, 0.92), "dark")

    for name, im in made.items():
        info = None
        if name.startswith("splash-icon"):
            # Lets the test suite detect a rename in brand.config.json that was not followed by regenerating the assets.
            info = PngImagePlugin.PngInfo()
            info.add_text("wordmark", WORDMARK)
        im.save(OUT / name, optimize=True, pnginfo=info)
    (OUT / "brand-mark.svg").write_text(svg("light", "BD Admission brand mark"), encoding="utf-8")
    (OUT / "brand-mark-dark.svg").write_text(svg("dark", "BD Admission brand mark (dark surfaces)"), encoding="utf-8")
    if preview_path:
        preview(made, preview_path)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--preview", type=Path, default=None)
    build(ap.parse_args().preview)
    print("brand assets written to", OUT)
