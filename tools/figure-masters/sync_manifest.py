#!/usr/bin/env python3
"""Sync data/asset-manifests/university-figures.json from the editable figure masters + build metrics.

    python3 tools/figure-masters/sync_manifest.py
    python3 tools/figure-masters/sync_manifest.py --approve <assetId> --by "<reviewer>" --technical "<note>" --subject "<note>"

Technical fields (path, SHA-256, size, bounds, master hashes) are always re-derived from the files on disk. Review state is
preserved across syncs, but is RESET to pending whenever the master spec hash changed: a changed master invalidates the
previous approval. `status` becomes "placed" only when both reviews are approved. Deterministic: no timestamps except the
explicit review date given by --approve (today's date).
"""
import argparse
import datetime
import hashlib
import json
import os
import sys

MASTERS = "data/asset-masters/university"
MANIFEST = "data/asset-manifests/university-figures.json"
PACKS = "data/question-packs"


def sha(path):
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--approve", action="append", default=[])
    ap.add_argument("--by", default="")
    ap.add_argument("--technical", default="")
    ap.add_argument("--subject", default="")
    args = ap.parse_args()

    existing = {}
    if os.path.exists(MANIFEST):
        for a in json.load(open(MANIFEST, encoding="utf-8")).get("assets", []):
            existing[a["assetId"]] = a

    records = []
    for name in sorted(os.listdir(MASTERS)):
        if not name.endswith(".figure.json"):
            continue
        spec_path = os.path.join(MASTERS, name)
        spec = json.load(open(spec_path, encoding="utf-8"))
        aid = spec["assetId"]
        metrics_path = spec_path[: -len(".figure.json")] + ".metrics.json"
        m = json.load(open(metrics_path, encoding="utf-8"))
        if m["masterSpecSha256"] != sha(spec_path):
            sys.exit(f"{aid}: metrics are stale for the current master spec; run build_figure.py first.")
        t = spec["target"]
        webp = os.path.join(PACKS, spec["output"])
        old = existing.get(aid)
        same_master = old is not None and old["master"]["specSha256"] == m["masterSpecSha256"]
        review = old["review"] if same_master else {"technical": {"state": "pending"}, "subject": {"state": "pending"}}
        if aid in args.approve:
            if not args.by:
                sys.exit("--approve needs --by")
            today = datetime.date.today().isoformat()
            review = {
                "technical": {"state": "approved", "date": today, "by": args.by, "note": args.technical},
                "subject": {"state": "approved", "date": today, "by": args.by, "note": args.subject},
            }
        approved = review["technical"]["state"] == "approved" and review["subject"]["state"] == "approved"
        records.append({
            "assetId": aid, "version": (old["version"] if same_master else (old["version"] + 1 if old else 1)),
            "status": "placed" if approved else "held",
            "university": t["university"], "subject": t["subject"], "packId": t["packId"],
            "questionId": t["questionId"], "placement": t["placement"], "optionId": t.get("optionId"),
            "sourceRef": {"questionNumber": t["questionNumber"], "sourceDocumentId": t["sourceDocumentId"]},
            "path": spec["output"], "sha256": sha(webp), "bytes": os.path.getsize(webp),
            "width": m["width"], "height": m["height"], "aspectRatio": m["aspectRatio"],
            "contentBounds": m["contentBounds"], "canvasOccupancy": m["canvasOccupancy"],
            "alt": spec["alt"],
            "master": {
                "spec": m["masterSpec"], "specSha256": m["masterSpecSha256"], "svg": m["masterSvg"], "svgSha256": m["masterSvgSha256"],
                "derivationNote": spec["derivationNote"],
            },
            "supersedes": t.get("supersedes", []),
            "review": review,
        })
    doc = {"schema": "university-figure-manifest/1", "namespace": "assets/univ-figures", "assets": records}
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=1)
        f.write("\n")
    for r in records:
        print(f"{r['assetId']}: v{r['version']} {r['status']} technical={r['review']['technical']['state']} subject={r['review']['subject']['state']}")


if __name__ == "__main__":
    main()
