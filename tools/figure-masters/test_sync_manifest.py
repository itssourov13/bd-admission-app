#!/usr/bin/env python3
"""Tests for sync_manifest.py. Run: python3 -m unittest discover -s tools/figure-masters -p "test_*.py" -v

Every test works on a throw-away copy of the figure masters / WebP exports / manifest in a temp directory, so the real
manifest and the real (pending) review states are never touched and never approved.
"""
import datetime
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
SCRIPT = os.path.join(HERE, "sync_manifest.py")
MANIFEST = "data/asset-manifests/university-figures.json"
MASTERS = "data/asset-masters/university"
EXPORTS = "data/question-packs/assets/univ-figures"


def run(cwd, *args):
    return subprocess.run([sys.executable, SCRIPT, *args], cwd=cwd, capture_output=True, text=True)


def read(cwd, rel=MANIFEST):
    with open(os.path.join(cwd, rel), "rb") as f:
        return f.read()


def load(cwd):
    return json.loads(read(cwd).decode("utf-8"))


class SyncManifestTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="sync-manifest-")
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        for rel in (MASTERS, EXPORTS):
            shutil.copytree(os.path.join(REPO, rel), os.path.join(self.tmp, rel))
        os.makedirs(os.path.join(self.tmp, os.path.dirname(MANIFEST)))
        shutil.copy(os.path.join(REPO, MANIFEST), os.path.join(self.tmp, MANIFEST))

    def first_asset(self):
        return load(self.tmp)["assets"][0]

    def test_real_manifest_is_in_sync_and_the_run_is_byte_idempotent(self):
        before = read(self.tmp)
        r = run(self.tmp)
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(read(self.tmp), before, "sync of an unchanged tree must not change a byte")
        self.assertEqual(run(self.tmp).returncode, 0)
        self.assertEqual(read(self.tmp), before, "second sync must not change a byte either")

    def test_a_fresh_manifest_is_derived_identically_from_masters_alone(self):
        before = read(self.tmp)
        os.remove(os.path.join(self.tmp, MANIFEST))
        self.assertEqual(run(self.tmp).returncode, 0)
        self.assertEqual(read(self.tmp), before)

    def test_records_are_sorted_by_master_file_name_and_start_held_and_pending(self):
        ids = [a["assetId"] for a in load(self.tmp)["assets"]]
        self.assertEqual(ids, sorted(ids))
        for a in load(self.tmp)["assets"]:
            self.assertEqual(a["status"], "held")
            self.assertEqual(a["review"], {"technical": {"state": "pending"}, "subject": {"state": "pending"}})

    def test_stale_metrics_stop_the_sync_without_writing(self):
        spec = [n for n in os.listdir(os.path.join(self.tmp, MASTERS)) if n.endswith(".figure.json")][0]
        path = os.path.join(self.tmp, MASTERS, spec)
        with open(path, "a", encoding="utf-8") as f:
            f.write("\n")  # spec changed, metrics (and its masterSpecSha256) not rebuilt
        before = read(self.tmp)
        r = run(self.tmp)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("stale", r.stderr)
        self.assertEqual(read(self.tmp), before)

    def test_technical_fields_are_rederived_from_disk(self):
        doc = load(self.tmp)
        doc["assets"][0]["sha256"] = "0" * 64
        doc["assets"][0]["width"] = 1
        with open(os.path.join(self.tmp, MANIFEST), "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
            f.write("\n")
        self.assertEqual(run(self.tmp).returncode, 0)
        fixed = load(self.tmp)["assets"][0]
        self.assertNotEqual(fixed["sha256"], "0" * 64)
        self.assertGreater(fixed["width"], 1)

    def test_approve_without_reviewer_is_refused_and_writes_nothing(self):
        aid = self.first_asset()["assetId"]
        before = read(self.tmp)
        r = run(self.tmp, "--approve", aid)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("--by", r.stderr)
        self.assertEqual(read(self.tmp), before)

    def test_approve_only_touches_the_named_asset_and_places_it(self):
        assets = load(self.tmp)["assets"]
        target, other = assets[0]["assetId"], assets[1]["assetId"]
        r = run(self.tmp, "--approve", target, "--by", "test reviewer", "--technical", "t", "--subject", "s")
        self.assertEqual(r.returncode, 0, r.stderr)
        after = {a["assetId"]: a for a in load(self.tmp)["assets"]}
        self.assertEqual(after[target]["status"], "placed")
        self.assertEqual(after[target]["review"]["technical"]["date"], datetime.date.today().isoformat())
        self.assertEqual(after[target]["review"]["subject"]["by"], "test reviewer")
        self.assertEqual(after[other]["status"], "held")
        self.assertEqual(after[other]["review"]["subject"], {"state": "pending"})

    def test_approval_is_kept_while_the_master_is_unchanged_and_resets_when_it_changes(self):
        target = self.first_asset()["assetId"]
        self.assertEqual(run(self.tmp, "--approve", target, "--by", "r", "--technical", "t", "--subject", "s").returncode, 0)
        self.assertEqual(run(self.tmp).returncode, 0)
        kept = {a["assetId"]: a for a in load(self.tmp)["assets"]}[target]
        self.assertEqual((kept["status"], kept["version"]), ("placed", 1))

        # Simulate a master edit: the stored spec hash no longer matches the (rebuilt) metrics.
        doc = load(self.tmp)
        for a in doc["assets"]:
            if a["assetId"] == target:
                a["master"]["specSha256"] = "f" * 64
        with open(os.path.join(self.tmp, MANIFEST), "w", encoding="utf-8") as f:
            json.dump(doc, f, ensure_ascii=False, indent=1)
            f.write("\n")
        self.assertEqual(run(self.tmp).returncode, 0)
        reset = {a["assetId"]: a for a in load(self.tmp)["assets"]}[target]
        self.assertEqual(reset["status"], "held")
        self.assertEqual(reset["version"], 2)
        self.assertEqual(reset["review"]["technical"], {"state": "pending"})
        self.assertEqual(reset["review"]["subject"], {"state": "pending"})


if __name__ == "__main__":
    unittest.main()
