#!/usr/bin/env python3
"""Compose the editable JSON masters for the 2026-12-03 university figures (original artwork, geometry only).

    python3 tools/figure-masters/author_figures.py   # writes data/asset-masters/university/*.figure.json

Coordinates are authored here from scratch; no screenshot or crop pixels are read, traced or embedded. The source image
was inspected once by a reviewer only to confirm the *concept* (topology, labels, plate polarity) - see
docs/audits/UNIVERSITY_FIGURE_REVIEW_2026-12-03.md for the per-figure review record.
"""
import json

OUT = "data/asset-masters/university/"
INK = "#111827"


def zigzag_h(x0, x1, y, n=5, amp=9):
    step = (x1 - x0) / (n * 2)
    pts = [[x0, y]]
    for i in range(n * 2):
        pts.append([x0 + step * (i + 0.5), y + (amp if i % 2 == 0 else -amp)])
    pts.append([x1, y])
    return pts


def circuit():
    """RU Physics q024. Source topology: top wire r1 - E1 - E2 - r2 (long plates of E1/E2 face each other, so the emfs
    oppose), R in the bottom wire, and an upward current arrow with label I beside the right wire. Labels are the
    source's own symbols only; the numeric values live in the question text."""
    top, bot, left, right = 50, 140, 20, 380
    items = []
    L = lambda x1, y1, x2, y2, w=None: items.append({"type": "line", "x1": x1, "y1": y1, "x2": x2, "y2": y2, **({"w": w} if w else {})})  # noqa: E731
    sym = lambda x, y, base, sub, anchor: items.append({"type": "text", "x": x, "y": y, "runs": [{"t": base, "italic": True}] + ([{"t": sub, "sub": True}] if sub else []), "size": 20, "anchor": anchor})  # noqa: E731
    # top wire, left to right
    L(left, top, 60, top)
    items.append({"type": "polyline", "points": zigzag_h(60, 120, top)})                  # r1
    L(120, top, 168, top)
    L(168, top - 8, 168, top + 8, 4.5)                                                     # E1 short (negative) plate
    L(178, top - 16, 178, top + 16, 2.2)                                                   # E1 long (positive) plate
    L(178, top, 200, top)
    L(200, top - 16, 200, top + 16, 2.2)                                                   # E2 long (positive) plate
    L(210, top - 8, 210, top + 8, 4.5)                                                     # E2 short (negative) plate
    L(210, top, 258, top)
    items.append({"type": "polyline", "points": zigzag_h(258, 318, top)})                 # r2
    L(318, top, right, top)
    # right wire, bottom wire with R, left wire
    L(right, top, right, bot)
    L(right, bot, 230, bot)
    items.append({"type": "polyline", "points": zigzag_h(170, 230, bot)})                 # R
    L(170, bot, left, bot)
    L(left, bot, left, top)
    # current I: upward arrow beside the right wire (counter-clockwise loop, E2 is the larger emf)
    L(404, 112, 404, 86)
    items.append({"type": "polygon", "points": [[404, 72], [397, 88], [411, 88]]})
    sym(420, 102, "I", None, "start")
    # labels (symbols only, as printed in the source)
    sym(90, top + 36, "r", "1", "middle")
    sym(182, top + 38, "E", "1", "end")
    sym(196, top + 38, "E", "2", "start")
    sym(288, top + 36, "r", "2", "middle")
    sym(200, bot - 22, "R", None, "middle")
    return {
        "schema": "university-figure-master/1",
        "assetId": "RU-PHY-ru-sci-c-2025-2026-ruc-group1-mcq-q024-111414-ch--stem--v1",
        "alt": "Series circuit loop. Along the top wire: resistor r1, cell E1, cell E2 and resistor r2, with the long plates of E1 and E2 facing each other. Resistor R is in the bottom wire. An upward arrow beside the right wire marks the current I.",
        "output": "assets/univ-figures/RU-PHY-ru-sci-c-2025-2026-ruc-group1-mcq-q024-111414-ch--stem--v1.webp",
        "ink": INK, "stroke": 2.4, "margin": 12, "scale": 3.0, "items": items,
        "target": {
            "university": "RU", "subject": "Physics", "packId": "ru-sci-c-2025-2026-ruc-group1-mcq-chorcha",
            "questionId": "ru-sci-c-2025-2026-ruc-group1-mcq-q024-111414-ch", "placement": "stem", "optionId": None,
            "questionNumber": 24, "sourceDocumentId": "ru-sci-c-2025-2026-ruc-group1-mcq-chorcha-lokkho-capture",
            "supersedes": ["assets/lokkho/1d2ed6ddaaa2ffe3093762c7.png"],
        },
        "derivationNote": "Original vector redraw (tools/figure-masters/author_figures.py). Topology and symbol labels follow the question's circuit: r1, E1, E2, r2 along the top wire with the long plates of E1 and E2 facing, R in the bottom wire, upward I. Coordinates authored from scratch; no source pixels embedded or traced.",
    }


def pentynone():
    """RU Chemistry q052: skeletal CH3-CH2-C(=O)-C#CH. 30-degree zigzag with 60-unit bonds. The carbonyl carbon sits on a
    HIGH vertex so its C=O points straight up, exactly 120 degrees from both chain bonds; the C#C-H unit is linear."""
    items = []
    b = lambda x1, y1, x2, y2, w=None: items.append({"type": "line", "x1": x1, "y1": y1, "x2": x2, "y2": y2, **({"w": w} if w else {})})  # noqa: E731
    c1, c2, c3 = (40, 120), (92, 150), (144, 120)     # CH3 (high), CH2 (low), C=O (high)
    b(*c1, *c2)
    b(*c2, *c3)
    # C=O: two parallel vertical bonds above C3 (equidistant from the bond axis), ending below the O label
    d = 4.2
    b(c3[0] - d, c3[1] + 2.4, c3[0] - d, 84)
    b(c3[0] + d, c3[1] + 2.4, c3[0] + d, 84)
    items.append({"type": "text", "x": c3[0], "y": 76, "runs": [{"t": "O"}], "size": 26, "anchor": "middle"})
    # C3-C4 single bond, then linear C4#C5 (three parallel bonds) and terminal H, all on one straight line (down-right)
    ux, uy = 52, 30
    n = (-30 / 60, 52 / 60)  # unit normal to (52,30)/60
    c4 = (c3[0] + ux, c3[1] + uy)
    c5 = (c4[0] + ux, c4[1] + uy)
    b(*c3, *c4)
    for off in (-5.5, 0, 5.5):
        b(c4[0] + n[0] * off, c4[1] + n[1] * off, c5[0] + n[0] * off, c5[1] + n[1] * off)
    hx, hy = c5[0] + ux * 0.62, c5[1] + uy * 0.62
    b(*c5, hx, hy)
    items.append({"type": "text", "x": hx + 10, "y": hy + 9, "runs": [{"t": "H"}], "size": 26, "anchor": "start"})
    return {
        "schema": "university-figure-master/1",
        "assetId": "RU-CHEM-ru-sci-c-2025-2026-ruc-group2-mcq-q052-111670-ch--stem--v1",
        "alt": "Skeletal structure of CH3-CH2-C(=O)-C≡CH: ethyl group, carbonyl carbon with a double-bonded oxygen, then a terminal alkyne.",
        "output": "assets/univ-figures/RU-CHEM-ru-sci-c-2025-2026-ruc-group2-mcq-q052-111670-ch--stem--v1.webp",
        "ink": INK, "stroke": 3.0, "margin": 10, "scale": 3.0, "items": items,
        "target": {
            "university": "RU", "subject": "Chemistry", "packId": "ru-sci-c-2025-2026-ruc-group2-mcq-chorcha",
            "questionId": "ru-sci-c-2025-2026-ruc-group2-mcq-q052-111670-ch", "placement": "stem", "optionId": None,
            "questionNumber": 52, "sourceDocumentId": "ru-sci-c-2025-2026-ruc-group2-mcq-chorcha-lokkho-capture",
            "supersedes": ["assets/reconstructed/ru-lokkho-2025-26-pent-1-yn-3-one.png"],
        },
        "derivationNote": "Original vector redraw (tools/figure-masters/author_figures.py) of the structure named in the question stem, CH3-CH2-C(=O)-C#CH: 30-degree zigzag, 120-degree carbonyl, linear alkyne. Generated from the formula; no source pixels embedded or traced.",
    }


for fig in (circuit(), pentynone()):
    path = OUT + fig["assetId"] + ".figure.json"
    with open(path, "w", encoding="utf-8") as f:
        json.dump(fig, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print("wrote", path)
