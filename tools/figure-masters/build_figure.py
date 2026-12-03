#!/usr/bin/env python3
"""Render an original app-owned figure master (JSON spec) to a tight SVG master and a lossless WebP export.

    python3 tools/figure-masters/build_figure.py data/asset-masters/university/<assetId>.figure.json

Spec (schema "university-figure-master/1"): vector items in abstract units, an ink colour and a safe margin. The SVG is
written beside the spec; the WebP goes to the asset path given by "output" (relative to data/question-packs). Nothing
here reads an existing screenshot, photo or camera crop. Deterministic: fixed supersampling, no timestamps.
Prints a JSON metrics record that the university-figure manifest copies.
"""
import hashlib
import json
import os
import subprocess
import sys
import tempfile
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw, ImageFont

SS = 4
FONT_DIR = "/usr/share/fonts/truetype/dejavu/"
FONTS = {(False, False): "DejaVuSans.ttf", (True, False): "DejaVuSans-Oblique.ttf", (False, True): "DejaVuSans-Bold.ttf", (True, True): "DejaVuSans-BoldOblique.ttf"}
SUB_SCALE, SUB_DY, SUP_DY = 0.72, 0.22, -0.36


def font(size, italic=False, bold=False):
    return ImageFont.truetype(FONT_DIR + FONTS[(italic, bold)], max(1, round(size)))


def runs_layout(item):
    size = item.get("size", 20)
    out, total = [], 0.0
    for r in item["runs"]:
        sub, sup = r.get("sub"), r.get("sup")
        s = size * (SUB_SCALE if (sub or sup) else 1)
        dy = size * (SUB_DY if sub else SUP_DY if sup else 0)
        italic = r.get("italic", item.get("italic", False))
        w = font(s * 10, italic, item.get("bold", False)).getlength(r["t"]) / 10
        out.append((r["t"], s, dy, italic, w))
        total += w
    return out, total


def start_x(item, total):
    a = item.get("anchor", "start")
    return item["x"] - (total / 2 if a == "middle" else total if a == "end" else 0)


def draw_items(spec, scale, ox, oy):
    k = scale * SS
    ink = spec.get("ink", "#111827")
    W, H = spec["_extent"]
    img = Image.new("RGBA", (round(W * k), round(H * k)), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    P = lambda x, y: ((x + ox) * k, (y + oy) * k)  # noqa: E731

    def dot(c, w):
        d.ellipse([c[0] - w / 2, c[1] - w / 2, c[0] + w / 2, c[1] + w / 2], fill=ink)

    for it in spec["items"]:
        t, w = it["type"], it.get("w", spec.get("stroke", 2.4)) * k
        if t == "line":
            a, b = P(it["x1"], it["y1"]), P(it["x2"], it["y2"])
            d.line([a, b], fill=ink, width=round(w))
            dot(a, w)
            dot(b, w)
        elif t == "polyline":
            pts = [P(*p) for p in it["points"]]
            d.line(pts, fill=ink, width=round(w), joint="curve")
            for c in pts:
                dot(c, w)
        elif t == "polygon":
            d.polygon([P(*p) for p in it["points"]], fill=ink)
        elif t == "circle":
            cx, cy = P(it["cx"], it["cy"])
            r = it["r"] * k
            if it.get("fill"):
                d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=ink)
            else:
                d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ink, width=round(w))
        elif t == "text":
            lay, total = runs_layout(it)
            x = start_x(it, total)
            for text, s, dy, italic, adv in lay:
                px, py = P(x, it["y"] + dy)
                d.text((px, py), text, font=font(s * k, italic, it.get("bold", False)), fill=ink, anchor="ls")
                x += adv
        else:
            raise SystemExit(f"unknown item type {t!r}")
    return img


def svg_for(spec, bbox):
    x0, y0, x1, y1 = bbox
    ink = spec.get("ink", "#111827")
    sw = spec.get("stroke", 2.4)
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0:.2f} {y0:.2f} {x1 - x0:.2f} {y1 - y0:.2f}" width="{x1 - x0:.0f}" height="{y1 - y0:.0f}" role="img" aria-label="{escape(spec["alt"])}">',
           f'<title>{escape(spec["alt"])}</title>',
           f'<g fill="none" stroke="{ink}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">']
    texts = []
    for it in spec["items"]:
        t, w = it["type"], it.get("w", sw)
        wa = f' stroke-width="{w}"' if w != sw else ""
        if t == "line":
            out.append(f'<line x1="{it["x1"]}" y1="{it["y1"]}" x2="{it["x2"]}" y2="{it["y2"]}"{wa}/>')
        elif t == "polyline":
            out.append('<polyline points="' + " ".join(f"{x},{y}" for x, y in it["points"]) + f'"{wa}/>')
        elif t == "polygon":
            out.append('<polygon fill="' + ink + '" points="' + " ".join(f"{x},{y}" for x, y in it["points"]) + '"/>')
        elif t == "circle":
            fill = f' fill="{ink}"' if it.get("fill") else ""
            out.append(f'<circle cx="{it["cx"]}" cy="{it["cy"]}" r="{it["r"]}"{fill}{wa}/>')
        elif t == "text":
            lay, _total = runs_layout(it)
            anchor = it.get("anchor", "start")
            weight = ' font-weight="bold"' if it.get("bold") else ""
            tsp, carry = [], 0.0
            for text, s, dy, italic, _adv in lay:
                shift = dy - carry
                carry = dy
                style = ' font-style="italic"' if italic else ' font-style="normal"'
                dyattr = f' dy="{shift:.2f}"' if abs(shift) > 1e-9 else ""
                tsp.append(f'<tspan font-size="{s:.2f}"{style}{dyattr}>{escape(text)}</tspan>')
            texts.append(f'<text x="{it["x"]}" y="{it["y"]}" text-anchor="{anchor}"{weight}>' + "".join(tsp) + "</text>")
    out.append("</g>")
    out.append(f'<g fill="{ink}" stroke="none" font-family="DejaVu Sans, Verdana, Arial, sans-serif">' + "".join(texts) + "</g>")
    out.append("</svg>")
    return "\n".join(out) + "\n"


def main(spec_path):
    raw = open(spec_path, "rb").read()
    spec = json.loads(raw)
    assert spec["schema"] == "university-figure-master/1", "unsupported schema"
    scale = spec.get("scale", 3.0)
    pad = 60
    xs, ys = [], []
    for it in spec["items"]:
        for key in ("x1", "x2", "x", "cx"):
            if key in it:
                xs.append(it[key])
        for key in ("y1", "y2", "y", "cy"):
            if key in it:
                ys.append(it[key])
        for p in it.get("points", []):
            xs.append(p[0])
            ys.append(p[1])
    ox, oy = pad - min(xs), pad - min(ys)
    spec["_extent"] = (max(xs) - min(xs) + 2 * pad + 200, max(ys) - min(ys) + 2 * pad + 60)
    big = draw_items(spec, scale, ox, oy)
    bb = big.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    if bb is None:
        raise SystemExit("empty figure")
    margin = spec.get("margin", 10) * scale * SS
    crop = tuple(round(c) for c in (max(0, bb[0] - margin), max(0, bb[1] - margin), min(big.width, bb[2] + margin), min(big.height, bb[3] + margin)))
    img = big.crop(crop)
    out_w, out_h = round(img.width / SS), round(img.height / SS)
    img = img.resize((out_w, out_h), Image.LANCZOS)
    cbb = img.getchannel("A").point(lambda a: 255 if a > 8 else 0).getbbox()
    bounds = [round(cbb[0] / out_w, 4), round(cbb[1] / out_h, 4), round(cbb[2] / out_w, 4), round(cbb[3] / out_h, 4)]
    occupancy = round((cbb[2] - cbb[0]) * (cbb[3] - cbb[1]) / (out_w * out_h), 4)
    inv = 1 / (scale * SS)
    bbox_units = (crop[0] * inv - ox, crop[1] * inv - oy, crop[2] * inv - ox, crop[3] * inv - oy)
    svg_path = os.path.splitext(os.path.splitext(spec_path)[0])[0] + ".svg"
    open(svg_path, "w", encoding="utf-8").write(svg_for(spec, bbox_units))
    out_path = os.path.join("data/question-packs", spec["output"])
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, "f.png")
        img.save(png, optimize=True)
        subprocess.run(["cwebp", "-quiet", "-lossless", "-z", "9", "-exact", png, "-o", out_path], check=True)
    print(json.dumps({
        "assetId": spec["assetId"], "path": spec["output"], "width": out_w, "height": out_h,
        "aspectRatio": round(out_w / out_h, 4), "contentBounds": bounds, "canvasOccupancy": occupancy,
        "sha256": hashlib.sha256(open(out_path, "rb").read()).hexdigest(), "bytes": os.path.getsize(out_path),
        "masterSpec": os.path.relpath(spec_path), "masterSvg": os.path.relpath(svg_path),
        "masterSpecSha256": hashlib.sha256(raw).hexdigest(),
        "masterSvgSha256": hashlib.sha256(open(svg_path, "rb").read()).hexdigest(),
    }, indent=2))


if __name__ == "__main__":
    main(sys.argv[1])
