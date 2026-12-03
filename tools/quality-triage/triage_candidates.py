#!/usr/bin/env python3
"""Read-only triage of the question-quality scanner output (scripts/audit-question-quality.mjs --json).

    node scripts/audit-question-quality.mjs --dir data/question-packs --min review --json /tmp/qaudit.json
    python3 tools/quality-triage/triage_candidates.py /tmp/qaudit.json [--out /tmp/triage.json]

It NEVER writes to data/. It joins each scanner finding with the live pack record and reports, per queue
(university / subject), the candidate counts and a few structural facts that help a human reviewer prioritise:

  * whether the source locator has a page (`@p?` means the page is unknown, so a page-level re-check is not possible);
  * for OPT_DUPLICATE: whether the stored correct key is one of the duplicated options (two options that look correct)
    and whether the duplicate is a short/math option (likely an authentic repeat) or longer text;
  * the record's answer/content verification state.

A finding stays a candidate. Nothing here proves a transcription defect; that needs independent original-paper evidence.
"""
import argparse
import collections
import glob
import json
import os
import re
import sys

PACKS = "data/question-packs"
QUEUE_ORDER = ["RU", "JU", "CU", "HSTU", "DU", "OTHER"]


def university(pack):
    p = pack.lower()
    for key, name in (("ru-", "RU"), ("ju-", "JU"), ("cu-", "CU"), ("hstu-", "HSTU"), ("du-", "DU")):
        if p.startswith(key):
            return name
    return "OTHER"


def load_packs():
    out = {}
    for f in glob.glob(os.path.join(PACKS, "*.json")):
        d = json.load(open(f, encoding="utf-8"))
        qs = d.get("questions", d if isinstance(d, list) else [])
        out[os.path.basename(f)] = {q["id"]: q for q in qs if isinstance(q, dict) and "id" in q}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("audit_json")
    ap.add_argument("--out")
    args = ap.parse_args()
    audit = json.load(open(args.audit_json, encoding="utf-8"))
    packs = load_packs()

    queues = collections.defaultdict(collections.Counter)
    rows = []
    for f in audit["findings"]:
        uni = university(f["pack"])
        q = packs.get(f["pack"], {}).get(f["questionId"], {})
        subject = q.get("subject", "?")
        apps = f.get("appearances") or []
        page_known = bool(apps) and not all("@p?" in a for a in apps)
        row = {
            "university": uni, "subject": subject, "pack": f["pack"], "questionId": f["questionId"],
            "signal": f["code"], "severity": f["severity"], "pageKnown": page_known,
            "answerVerification": q.get("answerVerificationStatus"), "contentVerification": q.get("contentVerificationStatus"),
        }
        if f["code"] == "OPT_DUPLICATE":
            m = re.match(r"(\w+) and (\w+) are identical", f.get("detail") or "")
            if m:
                a, b = m.groups()
                opts = {o["id"]: o.get("text", "") for o in q.get("options", [])}
                key = q.get("correctOptionIds") or []
                row["keyKnown"] = bool(key)
                row["keyIsDuplicated"] = bool(set(key) & {a, b})
                row["duplicateIsShortOrMath"] = len(opts.get(a, "")) <= 12 or "\\(" in opts.get(a, "")
        rows.append(row)
        queues[(uni, subject)][f["code"]] += 1
        queues[(uni, "*")][f["code"]] += 1

    print("Candidates by queue (university / subject -> signal counts)")
    for uni in QUEUE_ORDER:
        total = queues.get((uni, "*"))
        if not total:
            continue
        print(f"\n{uni}: {sum(total.values())}  {dict(total)}")
        for k in sorted(k for k in queues if k[0] == uni and k[1] != "*"):
            print(f"   {k[1]}: {sum(queues[k].values())}  {dict(queues[k])}")

    dups = [r for r in rows if r["signal"] == "OPT_DUPLICATE"]
    print("\nOPT_DUPLICATE structure")
    for uni in QUEUE_ORDER:
        d = [r for r in dups if r["university"] == uni]
        if d:
            print(f"  {uni}: {len(d)} total; key unknown in {sum(not r.get('keyKnown', True) for r in d)}; "
                  f"correct key is one of the duplicates in {sum(r.get('keyIsDuplicated', False) for r in d)}; "
                  f"short/math duplicate text in {sum(r.get('duplicateIsShortOrMath', False) for r in d)}; "
                  f"page known in {sum(r['pageKnown'] for r in d)}")
    print(f"\nFindings whose source page is known: {sum(r['pageKnown'] for r in rows)} of {len(rows)}")
    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            json.dump(rows, fh, ensure_ascii=False, indent=1)
            fh.write("\n")


if __name__ == "__main__":
    sys.exit(main())
