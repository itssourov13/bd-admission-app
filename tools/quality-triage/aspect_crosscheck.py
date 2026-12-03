#!/usr/bin/env python3
"""Read-only cross-check of scanner candidates against the independent ASPECT Master QB transcription.

    python3 tools/quality-triage/aspect_crosscheck.py /tmp/qaudit.json \
        --aspect /home/kali/gpt-workspace/bd-admission-app-data/aspect-master-qb-2026/extracted/aspect_questions.jsonl \
        [--out /tmp/aspect-crosscheck.json]

Matching requires the same university and subject, plus a true SequenceMatcher ratio >= 0.90.

Evidence grading (it never edits packs; it grades what a human may rely on):
  * ASPECT is a separately produced printed-book transcription (printed page numbers, its own OCR). It is INDEPENDENT of the
    Lokkho/Chorcha capture that supplied the RU packs, but it is a secondary compilation, NOT an original university paper.
  * Therefore the strongest result this script can give is "corroborated candidate" or "corroborated authentic repeat".
    Neither authorises a pack edit by itself (AGENTS.md: duplicate options need a matching ORIGINAL source-page review).

For OPT_DUPLICATE findings it compares the two duplicated options in the pack with the same two positions in the best-matching
ASPECT record:
  authentic_repeat_corroborated  ASPECT prints the same two options identically too
  pack_differs_from_aspect       ASPECT prints those two options differently -> possible pack transcription defect
  no_match / weak_match          no ASPECT record with a close enough stem (ratio < MATCH_MIN)
"""
import argparse
import collections
import difflib
import glob
import json
import os
import re
import sys

PACKS = "data/question-packs"
MATCH_MIN = 0.90
OPT_POS = {0: "A", 1: "B", 2: "C", 3: "D", 4: "E"}
LATEX = re.compile(r"\\(?:mathrm|text|left|right|frac|sqrt|vec|cdot|times|quad|\(|\)|,|;|!)|[{}$^_]")


def norm(s):
    s = LATEX.sub("", s or "")
    s = s.lower()
    return re.sub(r"[\W_]+", "", s, flags=re.UNICODE)


def load_packs():
    out = {}
    for f in glob.glob(os.path.join(PACKS, "*.json")):
        d = json.load(open(f, encoding="utf-8"))
        qs = d.get("questions", d if isinstance(d, list) else [])
        out[os.path.basename(f)] = {q["id"]: q for q in qs if isinstance(q, dict) and "id" in q}
    return out


def load_aspect(path):
    rows = []
    for line in open(path, encoding="utf-8"):
        r = json.loads(line)
        rows.append((norm(r.get("stem")), r))
    return rows


def best_match(stem_n, subject, university, aspect):
    best, score = None, 0.0
    subject_key = (subject or "").strip().casefold()
    university_key = (university or "").strip().casefold()
    for n, r in aspect:
        if subject_key and (r.get("subject") or "").strip().casefold() != subject_key:
            continue
        aspect_university = (r.get("university") or r.get("university_block") or "").strip().casefold()
        if university_key and aspect_university and aspect_university != university_key:
            continue
        if not n or abs(len(n) - len(stem_n)) > max(8, len(stem_n) * 0.25):
            continue
        sm = difflib.SequenceMatcher(None, stem_n, n)
        if sm.real_quick_ratio() < MATCH_MIN or sm.quick_ratio() < MATCH_MIN:
            continue
        ratio = sm.ratio()
        if ratio < MATCH_MIN:
            continue
        if ratio > score:
            best, score = r, ratio
    return best, score


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audit_json")
    ap.add_argument("--aspect", required=True)
    ap.add_argument("--out")
    args = ap.parse_args()
    audit = json.load(open(args.audit_json, encoding="utf-8"))
    packs = load_packs()
    aspect = load_aspect(args.aspect)

    results, tally = [], collections.Counter()
    for f in audit["findings"]:
        if f["code"] not in ("OPT_DUPLICATE", "OPT_LABEL_PREFIX", "BANGLA_CARET_ARTEFACT"):
            continue
        q = packs.get(f["pack"], {}).get(f["questionId"])
        if not q:
            continue
        stem_n = norm(q.get("text"))
        pack_name = f["pack"].lower()
        university = next((u for p, u in (("ru-", "RU"), ("ju-", "JU"), ("cu-", "CU"), ("hstu-", "HSTU"), ("du-", "DU")) if pack_name.startswith(p)), None)
        rec, score = best_match(stem_n, q.get("subject"), university, aspect) if len(stem_n) >= 12 else (None, 0.0)
        status, detail = "no_match", None
        if rec:
            opts = [o.get("text", "") for o in q.get("options", [])]
            if f["code"] == "OPT_DUPLICATE":
                m = re.match(r"(\w+) and (\w+) are identical", f.get("detail") or "")
                if m:
                    ids = [o["id"] for o in q.get("options", [])]
                    pa, pb = ids.index(m.group(1)), ids.index(m.group(2))
                    ka, kb = OPT_POS.get(pa), OPT_POS.get(pb)
                    va, vb = rec["options"].get(ka), rec["options"].get(kb)
                    if va is None or vb is None:
                        status = "aspect_option_missing"
                    elif norm(va) == norm(vb):
                        status = "authentic_repeat_corroborated"
                    else:
                        status = "pack_differs_from_aspect"
                    detail = {"packOptions": [opts[pa], opts[pb]], "aspectOptions": [va, vb]}
            else:
                status = "matched_needs_manual_compare"
                detail = {"aspectStem": rec.get("stem")}
            detail = detail or {}
            detail.update({"aspectId": rec["id"], "aspectPrintedPage": rec.get("printed_page"), "aspectFlags": rec.get("flags"), "stemRatio": round(score, 3)})
        tally[(f["code"], status)] += 1
        results.append({"pack": f["pack"], "questionId": f["questionId"], "signal": f["code"], "status": status, "detail": detail})

    for (code, status), n in sorted(tally.items()):
        print(f"{code:24s} {status:34s} {n}")
    print(f"total graded: {len(results)}")
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(results, fh, ensure_ascii=False, indent=1)
            fh.write("\n")


if __name__ == "__main__":
    sys.exit(main())
