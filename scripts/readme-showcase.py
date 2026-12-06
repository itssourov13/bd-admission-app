#!/usr/bin/env python3
"""Rebuilds the README showcase panels and banner from genuine device captures.

Usage: python3 scripts/readme-showcase.py [SOURCE_DIR]

SOURCE_DIR defaults to /home/kali/gpt-workspace/bd-admission-app-data/issues/screenshort (1220x2712 JPEG captures that are NOT stored
in this repository). Only the Android status bar strip is cropped; the app pixels are never edited, redrawn or composited with
invented UI. The design adds the brand background, a headline and a plain phone frame. Fonts come from the project's own
@expo-google-fonts packages so the artwork matches the app typography. Requires Pillow.
Mapping and dimensions are documented in docs/README_VISUALS.md.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("/home/kali/gpt-workspace/bd-admission-app-data/issues/screenshort")
OUT = ROOT / "docs" / "assets"
FONTS = ROOT / "node_modules" / "@expo-google-fonts"
STATUS_BAR_PX = 96  # source pixels removed from the top: clock, network speed and battery of the capture device

NAVY_TOP, NAVY_BOTTOM = (11, 20, 32), (18, 34, 54)
MINT, GOLD, EMERALD = (110, 211, 179), (232, 171, 53), (22, 134, 106)
WHITE, MUTED = (255, 255, 255), (178, 192, 208)

# (output file, source capture, eyebrow, headline)
PANELS = [
    ("01-home.jpg", "showcase-09.jpg", "HOME", "Practise, even offline"),
    ("02-store.jpg", "showcase-05.jpg", "STORE", "Download once, learn offline"),
    ("03-publications.jpg", "showcase-06.jpg", "PUBLICATIONS", "Question banks by publisher"),
    ("04-flash.jpg", "showcase-03.jpg", "FLASH QUESTIONS", "Beat the 30-second clock"),
    ("05-standard-exam.jpg", "showcase-04.jpg", "STANDARD EXAM", "Timed mock exams"),
]


def font(family: str, weight: str, size: int) -> ImageFont.FreeTypeFont:
    name = f"{family.capitalize()}_{weight}"
    return ImageFont.truetype(str(FONTS / family / weight / f"{name}.ttf"), size)


def gradient(size, top, bottom):
    w, h = size
    base = Image.new("RGB", size, top)
    strip = Image.new("RGB", (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        strip.putpixel((0, y), tuple(round(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
    base.paste(strip.resize(size), (0, 0))
    return base


def glow(canvas, center, radius, color, alpha):
    layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse([center[0] - radius, center[1] - radius, center[0] + radius, center[1] + radius], fill=color + (alpha,))
    layer = layer.filter(ImageFilter.GaussianBlur(radius * 0.55))
    canvas.paste(layer, (0, 0), layer)


def spaced(draw, xy, text, fnt, fill, spacing):
    x, y = xy
    for ch in text:
        draw.text((x, y), ch, font=fnt, fill=fill)
        x += fnt.getlength(ch) + spacing
    return x


def wrap(text, fnt, max_width):
    lines, line = [], ""
    for word in text.split():
        trial = f"{line} {word}".strip()
        if fnt.getlength(trial) <= max_width or not line:
            line = trial
        else:
            lines.append(line)
            line = word
    lines.append(line)
    return lines


def phone(capture: Path, width: int) -> Image.Image:
    """Capture without its status bar, scaled to `width`, inside a plain rounded frame with a soft shadow."""
    shot = Image.open(capture).convert("RGB")
    shot = shot.crop((0, STATUS_BAR_PX, shot.width, shot.height))
    border = max(5, round(width * 0.012))
    inner_w = width - 2 * border
    inner_h = round(shot.height * inner_w / shot.width)
    shot = shot.resize((inner_w, inner_h), Image.LANCZOS)
    radius = round(width * 0.075)
    pad = round(width * 0.12)
    frame = Image.new("RGBA", (width + 2 * pad, inner_h + 2 * border + 2 * pad), (0, 0, 0, 0))
    shadow = Image.new("RGBA", frame.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).rounded_rectangle([pad, pad + pad // 3, pad + width, pad + pad // 3 + inner_h + 2 * border], radius, fill=(0, 0, 0, 150))
    frame.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(pad * 0.45)))
    d = ImageDraw.Draw(frame)
    d.rounded_rectangle([pad, pad, pad + width, pad + inner_h + 2 * border], radius, fill=(44, 60, 80, 255))
    mask = Image.new("L", (inner_w, inner_h), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, inner_w, inner_h], radius - border, fill=255)
    frame.paste(shot, (pad + border, pad + border), mask)
    return frame


def build_panel(out_name, src_name, eyebrow, headline, logo):
    W, H = 900, 1800
    img = gradient((W, H), NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    glow(img, (120, 160), 380, EMERALD, 120)
    glow(img, (W - 40, H - 80), 380, GOLD, 22)
    d = ImageDraw.Draw(img)
    img.alpha_composite(logo.resize((56, 56), Image.LANCZOS), (64, 54))
    spaced(d, (136, 66), eyebrow, font("manrope", "700Bold", 26), MINT, 4)
    head = font("fraunces", "700Bold", 66)
    lines = wrap(headline, head, W - 128)
    assert len(lines) <= 2, f"headline wraps to {len(lines)} lines: {headline}"
    for i, line in enumerate(lines):
        d.text((64, 128 + i * 76), line, font=head, fill=WHITE)
    p = phone(SRC / src_name, 680)
    img.alpha_composite(p, ((W - p.width) // 2, 300 - (p.width - 680) // 2))
    out = OUT / "showcase" / out_name
    img.convert("RGB").save(out, "JPEG", quality=84, optimize=True, progressive=True)
    return out, img.size


def build_banner(logo):
    W, H = 1600, 560
    img = gradient((W, H), NAVY_TOP, NAVY_BOTTOM).convert("RGBA")
    glow(img, (180, 120), 360, EMERALD, 110)
    glow(img, (1520, 540), 340, GOLD, 24)
    d = ImageDraw.Draw(img)
    img.alpha_composite(logo.resize((104, 104), Image.LANCZOS), (96, 96))
    d.text((226, 104), "BD Admission", font=font("fraunces", "700Bold", 70), fill=WHITE)
    d.text((100, 232), "Prepare smarter. Move forward.", font=font("manrope", "700Bold", 36), fill=MINT)
    sub = font("manrope", "600SemiBold", 25)
    d.text((100, 290), "Offline-first admission preparation for Bangladesh.", font=sub, fill=MUTED)
    d.text((100, 328), "University and medical questions in Bangla or English.", font=sub, fill=MUTED)
    chip = font("manrope", "700Bold", 20)
    x = 100
    for label in ("Offline-first", "Signed Store", "Bangla + English", "Android"):
        w = int(chip.getlength(label)) + 32
        tint = Image.new("RGBA", img.size, (0, 0, 0, 0))
        ImageDraw.Draw(tint).rounded_rectangle([x, 410, x + w, 454], 22, fill=(255, 255, 255, 16), outline=(70, 96, 120, 255), width=2)
        img.alpha_composite(tint)
        d.text((x + 16, 420), label, font=chip, fill=(214, 226, 238))
        x += w + 12
    # Three real captures peek up from the bottom edge: Store, Home (centre, larger), Flash Questions.
    for src_name, width, left, top in (("showcase-05.jpg", 230, 870, 150), ("showcase-09.jpg", 280, 1100, 70), ("showcase-03.jpg", 230, 1350, 150)):
        p = phone(SRC / src_name, width)
        pad = round(width * 0.12)
        img.alpha_composite(p, (left - pad, top - pad))
    out = OUT / "brand" / "readme-banner.png"
    img.convert("RGB").save(out, "PNG", optimize=True)
    return out, img.size


def main():
    (OUT / "showcase").mkdir(parents=True, exist_ok=True)
    logo = Image.open(ROOT / "assets" / "brand" / "logo-mark-dark.png").convert("RGBA")
    results = [build_panel(*p, logo) for p in PANELS] + [build_banner(logo)]
    for path, size in results:
        print(f"{path.relative_to(ROOT)}  {size[0]}x{size[1]}  {path.stat().st_size / 1024:.0f} KiB")


if __name__ == "__main__":
    main()
