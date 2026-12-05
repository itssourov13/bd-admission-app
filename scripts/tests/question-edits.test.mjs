import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyLedgers, auditAgainstBaseline, loadLedgers, parseField, residualOfPack, residualOfQuestion, validateLedger } from "../lib/question-edits.mjs";

const PACK = "pack-a.json";
const OTHER = "pack-b.json";
const clone = (v) => JSON.parse(JSON.stringify(v));

const makePack = (id = "pack-a") => ({
  batch: { id, title: "Test pack", verification: { content: "unverified" } },
  questions: [
    {
      id: `${id}-q1`, number: 1, text: "H 2 SO 4 is a strong acid", explanation: "old explanation",
      options: [{ id: "a", text: "one" }, { id: "b", text: "two", assetPaths: ["assets/ns/old.png"] }, { id: "c", text: "three" }],
      correctOptionIds: ["b"], source: { page: 3 }, answerVerificationStatus: "verified", practiceGate: "open", appearances: [{ year: 2020 }]
    },
    { id: `${id}-q2`, number: 2, text: "second", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }], correctOptionIds: ["a"], answerVerificationStatus: "unverified", practiceGate: "closed" }
  ]
});

const edit = (over = {}) => ({ id: "E1", packFile: PACK, questionId: "pack-a-q1", field: "text", before: "H 2 SO 4 is a strong acid", after: "H₂SO₄ is a strong acid", category: "format", evidence: "source page 3", ...over });
const ledger = (...edits) => ({ file: "ledger.json", doc: { schema: "question-edit-ledger/1", edits } });

function fixture({ git = false, packs = { [PACK]: makePack() } } = {}) {
  const root = mkdtempSync(join(tmpdir(), "question-edits-"));
  mkdirSync(join(root, "data/question-packs"), { recursive: true });
  for (const [name, pack] of Object.entries(packs)) writeFileSync(join(root, "data/question-packs", name), JSON.stringify(pack, null, 2) + "\n");
  if (git) {
    const g = (...args) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
    g("init", "-q"); g("config", "user.email", "t@example.com"); g("config", "user.name", "t"); g("config", "commit.gpgsign", "false");
    g("add", "-A"); g("commit", "-q", "-m", "baseline");
  }
  return root;
}
const withRoot = (opts, fn) => {
  const root = fixture(opts);
  try { return fn(root); } finally { rmSync(root, { recursive: true, force: true }); }
};
const readPack = (root, name = PACK) => JSON.parse(readFileSync(join(root, "data/question-packs", name), "utf8"));
const rawPack = (root, name = PACK) => readFileSync(join(root, "data/question-packs", name), "utf8");
const hasError = (errors, pattern) => errors.some((e) => pattern.test(e));

// ------------------------------------------------------------------------------------------------------------- parseField
test("parseField accepts only the editable display fields and option text/asset lists", () => {
  assert.deepEqual(parseField("text"), { kind: "question", name: "text" });
  assert.deepEqual(parseField("explanation"), { kind: "question", name: "explanation" });
  assert.deepEqual(parseField("assetPaths"), { kind: "question", name: "assetPaths" });
  assert.deepEqual(parseField("explanationAssetPaths"), { kind: "question", name: "explanationAssetPaths" });
  assert.deepEqual(parseField("options.b.text"), { kind: "option", optionId: "b", name: "text" });
  assert.deepEqual(parseField("options.opt-1.assetPaths"), { kind: "option", optionId: "opt-1", name: "assetPaths" });
  for (const bad of ["id", "correctOptionIds", "options", "options.b.id", "options.b.isCorrect", "options..text", "options.b.text.x", "answerVerificationStatus", "practiceGate", "source", "appearances", "number", ""]) {
    assert.equal(parseField(bad), null, bad);
  }
});

// ------------------------------------------------------------------------------------------------------------- static validation
test("validateLedger: schema, required keys, duplicates, no-ops, blanking and non-editable fields", () => {
  assert.match(validateLedger({ schema: "x/1", edits: [] }, "L")[0], /unsupported schema/);
  assert.deepEqual(validateLedger(ledger(edit()).doc, "L"), []);
  const cases = [
    [edit({ evidence: "" }), /missing "evidence"/],
    [edit({ category: undefined }), /missing "category"/],
    [(() => { const e = edit(); delete e.before; return e; })(), /before and after are both required/],
    [edit({ after: "H 2 SO 4 is a strong acid" }), /before equals after/],
    [edit({ field: "correctOptionIds", before: ["b"], after: ["a"] }), /not editable/],
    [edit({ field: "options.b.id", before: "b", after: "z" }), /not editable/],
    [edit({ after: "   " }), /may not blank out text/],
    [edit({ after: 5 }), /text edits need string before\/after/],
    [edit({ field: "assetPaths", before: [], after: ["not-an-asset"] }), /must start with "assets\/"/],
    [edit({ field: "assetPaths", before: [], after: ["assets/ns/a.png", "assets/ns/a.png"] }), /repeats asset/],
    [edit({ field: "explanationAssetPaths", before: [], after: "assets/ns/a.png" }), /must be an array/]
  ];
  for (const [e, pattern] of cases) assert.ok(hasError(validateLedger(ledger(e).doc, "L"), pattern), String(pattern));
  assert.ok(hasError(validateLedger(ledger(edit(), edit({ field: "explanation", before: "old explanation", after: "new" })).doc, "L"), /duplicate edit id/));
});

// ------------------------------------------------------------------------------------------------------------- apply
test("apply writes a minimal, round-trippable diff and changes nothing outside the edited field", () => {
  withRoot({}, (root) => {
    const before = readPack(root);
    const r = applyLedgers(root, [ledger(edit())]);
    assert.deepEqual(r.errors, []);
    assert.equal(r.applied, 1);
    const after = readPack(root);
    assert.equal(after.questions[0].text, "H₂SO₄ is a strong acid");
    assert.equal(residualOfPack(after), residualOfPack(before));
    assert.deepEqual(after.questions[1], before.questions[1]);
    assert.equal(rawPack(root), JSON.stringify(after, null, 2) + "\n");
  });
});

test("apply is idempotent: a second run reports 'already' and leaves the file byte-identical", () => {
  withRoot({}, (root) => {
    const l = [ledger(edit(), edit({ id: "E2", field: "explanation", before: "old explanation", after: "new explanation" }))];
    assert.equal(applyLedgers(root, l).applied, 2);
    const first = rawPack(root);
    const second = applyLedgers(root, l);
    assert.deepEqual(second.errors, []);
    assert.equal(second.applied, 0);
    assert.equal(second.already, 2);
    assert.equal(rawPack(root), first);
  });
});

test("apply edits option text and option/stem asset lists by option id", () => {
  withRoot({}, (root) => {
    const r = applyLedgers(root, [ledger(
      edit({ id: "O1", field: "options.a.text", before: "one", after: "ONE" }),
      edit({ id: "O2", field: "options.b.assetPaths", before: ["assets/ns/old.png"], after: ["assets/ns/new.png"] }),
      edit({ id: "O3", field: "assetPaths", before: null, after: ["assets/ns/stem.png"] })
    )]);
    assert.deepEqual(r.errors, []);
    const q = readPack(root).questions[0];
    assert.equal(q.options[0].text, "ONE");
    assert.deepEqual(q.options[1].assetPaths, ["assets/ns/new.png"]);
    assert.deepEqual(q.assetPaths, ["assets/ns/stem.png"]);
    assert.deepEqual(q.options.map((o) => o.id), ["a", "b", "c"], "option ids and order are untouched");
    assert.deepEqual(q.correctOptionIds, ["b"]);
  });
});

test("before: null means the field is absent; after: null removes it; a present value never matches null", () => {
  withRoot({}, (root) => {
    const add = [ledger(edit({ id: "N1", field: "assetPaths", before: null, after: ["assets/ns/stem.png"] }))];
    assert.equal(applyLedgers(root, add).applied, 1);
    assert.equal(applyLedgers(root, add).already, 1);
    const remove = [ledger(edit({ id: "N2", field: "assetPaths", before: ["assets/ns/stem.png"], after: null }))];
    assert.equal(applyLedgers(root, remove).applied, 1);
    assert.equal("assetPaths" in readPack(root).questions[0], false);
  });
  withRoot({}, (root) => {
    // option b already carries an asset list, so a ledger that claims it was absent must not overwrite it
    const r = applyLedgers(root, [ledger(edit({ id: "N3", field: "options.b.assetPaths", before: null, after: ["assets/ns/new.png"] }))]);
    assert.ok(hasError(r.errors, /N3: pre-condition mismatch/));
    assert.deepEqual(readPack(root).questions[0].options[1].assetPaths, ["assets/ns/old.png"]);
  });
});

// ------------------------------------------------------------------------------------------------------------- pre-conditions
test("pre-condition mismatch: the live value is neither before nor after, so nothing is written", () => {
  withRoot({}, (root) => {
    const raw = rawPack(root);
    const r = applyLedgers(root, [ledger(edit({ before: "something else entirely" }))]);
    assert.ok(hasError(r.errors, /pre-condition mismatch for pack-a-q1 text/));
    assert.equal(rawPack(root), raw);
  });
});

test("all-or-nothing per pack file: one bad edit blocks the other good edits of the same file, but not another pack file", () => {
  withRoot({ packs: { [PACK]: makePack(), [OTHER]: makePack("pack-b") } }, (root) => {
    const good = edit({ id: "G1" });
    const bad = edit({ id: "B1", field: "explanation", before: "WRONG", after: "new" });
    const otherGood = edit({ id: "G2", packFile: OTHER, questionId: "pack-b-q1" });
    const rawA = rawPack(root, PACK);
    const r = applyLedgers(root, [ledger(good, bad, otherGood)]);
    assert.ok(hasError(r.errors, /B1: pre-condition mismatch/));
    assert.equal(rawPack(root, PACK), rawA, "pack with an error is untouched");
    assert.equal(readPack(root, OTHER).questions[0].text, "H₂SO₄ is a strong acid", "an independent pack file is still applied");
    assert.deepEqual(r.files.map((f) => f.packFile), [OTHER]);
  });
});

test("question not found, ambiguous question id, option not found and missing pack file are reported", () => {
  withRoot({}, (root) => {
    assert.ok(hasError(applyLedgers(root, [ledger(edit({ questionId: "nope" }))]).errors, /question nope found 0 times/));
    assert.ok(hasError(applyLedgers(root, [ledger(edit({ field: "options.z.text", before: "x", after: "y" }))]).errors, /pre-condition mismatch|option z not found/));
    assert.ok(hasError(applyLedgers(root, [ledger(edit({ packFile: "ghost.json" }))]).errors, /ghost\.json: pack file not found/));
  });
  const dup = makePack();
  dup.questions.push(clone(dup.questions[0]));
  withRoot({ packs: { [PACK]: dup } }, (root) => assert.ok(hasError(applyLedgers(root, [ledger(edit())]).errors, /found 2 times/)));
});

test("two ledger entries may not edit the same field of the same question", () => {
  withRoot({}, (root) => {
    const r = applyLedgers(root, [ledger(edit({ id: "A" }), edit({ id: "B", after: "different" }))]);
    assert.ok(hasError(r.errors, /edited by more than one ledger entry/));
    assert.equal(readPack(root).questions[0].text, "H 2 SO 4 is a strong acid");
  });
});

test("a pack that does not round-trip through JSON.stringify(…, 2) is refused rather than reformatted", () => {
  withRoot({}, (root) => {
    const file = join(root, "data/question-packs", PACK);
    writeFileSync(file, JSON.stringify(makePack())); // compact, no trailing newline
    const r = applyLedgers(root, [ledger(edit())]);
    assert.ok(hasError(r.errors, /does not round-trip/));
    assert.equal(readFileSync(file, "utf8"), JSON.stringify(makePack()));
  });
});

// ------------------------------------------------------------------------------------------------------------- dry run
test("dry run verifies and counts but never writes", () => {
  withRoot({}, (root) => {
    const raw = rawPack(root);
    const r = applyLedgers(root, [ledger(edit())], { dryRun: true });
    assert.deepEqual(r.errors, []);
    assert.equal(r.applied, 1);
    assert.equal(rawPack(root), raw);
  });
});

// ------------------------------------------------------------------------------------------------------------- identity invariants
test("residual covers ids, option ids/order, keys, provenance, appearances, statuses, gates and pack-level keys", () => {
  const base = makePack();
  const baseResidual = residualOfPack(base);
  const mutations = {
    "question id": (p) => { p.questions[0].id = "other"; },
    "question order": (p) => { p.questions.reverse(); },
    "option id": (p) => { p.questions[0].options[0].id = "z"; },
    "option order": (p) => { p.questions[0].options.reverse(); },
    "correct key": (p) => { p.questions[0].correctOptionIds = ["a"]; },
    "answer status": (p) => { p.questions[0].answerVerificationStatus = "unverified"; },
    "practice gate": (p) => { p.questions[0].practiceGate = "closed"; },
    "appearances": (p) => { p.questions[0].appearances.push({ year: 1999 }); },
    "source": (p) => { p.questions[0].source.page = 99; },
    "pack-level key": (p) => { p.batch.verification.content = "verified"; },
    "extra question key": (p) => { p.questions[0].provenance = "x"; },
    "question count": (p) => { p.questions.pop(); }
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const p = clone(base); mutate(p);
    assert.notEqual(residualOfPack(p), baseResidual, `${name} must change the residual`);
  }
  const display = clone(base);
  display.questions[0].text = "changed"; display.questions[0].explanation = "changed"; display.questions[0].assetPaths = ["assets/ns/x.png"];
  display.questions[0].explanationAssetPaths = ["assets/ns/y.png"]; display.questions[0].options[0].text = "changed"; display.questions[0].options[1].assetPaths = [];
  assert.equal(residualOfPack(display), baseResidual, "display fields are the only editable surface");
  assert.deepEqual(residualOfQuestion({ id: "q", text: "t", options: [{ id: "a", text: "x", assetPaths: [], extra: 1 }] }), { id: "q", options: [{ id: "a", extra: 1 }] });
});

// ------------------------------------------------------------------------------------------------------------- baseline audit
test("baseline audit passes after a ledger-only change and catches a hand edit that slipped in beside it", () => {
  withRoot({ git: true }, (root) => {
    const l = [ledger(edit())];
    assert.deepEqual(applyLedgers(root, l).errors, []);
    assert.deepEqual(auditAgainstBaseline(root, l, "HEAD"), []);
    // an unrelated, hand-made change to a correct key, in the same pack file
    const pack = readPack(root);
    pack.questions[1].correctOptionIds = ["b"];
    writeFileSync(join(root, "data/question-packs", PACK), JSON.stringify(pack, null, 2) + "\n");
    assert.ok(hasError(auditAgainstBaseline(root, l, "HEAD"), /identity differs from HEAD/));
  });
});

test("baseline audit catches status, option-order and id drift, and reports a pack missing at the baseline", () => {
  const drift = {
    status: (p) => { p.questions[0].answerVerificationStatus = "unverified"; },
    order: (p) => { p.questions[0].options.reverse(); },
    id: (p) => { p.questions[1].id = "renamed"; }
  };
  for (const [name, mutate] of Object.entries(drift)) {
    withRoot({ git: true }, (root) => {
      const pack = readPack(root); mutate(pack);
      writeFileSync(join(root, "data/question-packs", PACK), JSON.stringify(pack, null, 2) + "\n");
      assert.ok(hasError(auditAgainstBaseline(root, [ledger(edit())], "HEAD"), /identity differs/), name);
    });
  }
  withRoot({ git: true }, (root) => {
    assert.ok(hasError(auditAgainstBaseline(root, [ledger(edit({ packFile: "never-committed.json" }))], "HEAD"), /not present at HEAD; cannot audit identity/));
  });
});

// ------------------------------------------------------------------------------------------------------------- ledger loading
test("loadLedgers reads data/question-edits/*.json in name order, or an explicit file list; missing dir is empty", () => {
  withRoot({}, (root) => {
    assert.deepEqual(loadLedgers(root), []);
    mkdirSync(join(root, "data/question-edits"), { recursive: true });
    writeFileSync(join(root, "data/question-edits/b.json"), JSON.stringify({ schema: "question-edit-ledger/1", edits: [] }));
    writeFileSync(join(root, "data/question-edits/a.json"), JSON.stringify({ schema: "question-edit-ledger/1", edits: [] }));
    writeFileSync(join(root, "data/question-edits/notes.txt"), "ignored");
    assert.deepEqual(loadLedgers(root).map((l) => l.file.split("/").pop()), ["a.json", "b.json"]);
    assert.deepEqual(loadLedgers(root, [join(root, "data/question-edits/b.json")]).map((l) => l.file.split("/").pop()), ["b.json"]);
  });
});

test("CLI: dry-run, apply, --check and a failing --check exit codes", () => {
  withRoot({ git: true }, (root) => {
    mkdirSync(join(root, "data/question-edits"), { recursive: true });
    mkdirSync(join(root, "scripts/lib"), { recursive: true });
    mkdirSync(join(root, "src/services"), { recursive: true });
    // run a copy that lives inside the fixture; the fixture is also its content root (CONTENT_ROOT)
    const repo = new URL("../../", import.meta.url).pathname;
    for (const f of ["scripts/apply-question-edits.mjs", "scripts/lib/question-edits.mjs", "scripts/lib/content-root.mjs", "src/services/assetRefs.mjs"]) writeFileSync(join(root, f), readFileSync(join(repo, f)));
    writeFileSync(join(root, "data/question-edits/one.json"), JSON.stringify({ schema: "question-edit-ledger/1", edits: [edit()] }));
    const cli = (...args) => { try { return { code: 0, out: execFileSync("node", ["scripts/apply-question-edits.mjs", ...args], { cwd: root, env: { ...process.env, CONTENT_ROOT: root }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) }; } catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; } };
    assert.equal(cli("--check").code, 1, "an unapplied ledger fails --check");
    const dry = cli("--dry-run");
    assert.equal(dry.code, 0);
    assert.match(dry.out, /Dry run: 1 edit\(s\) would be written/);
    assert.equal(readPack(root).questions[0].text, "H 2 SO 4 is a strong acid");
    const applied = cli();
    assert.equal(applied.code, 0);
    assert.match(applied.out, /Applied: 1 edit\(s\) written/);
    assert.equal(cli("--check", "--baseline", "HEAD").code, 0);
    assert.match(cli().out, /0 edit\(s\) written, 1 already in place/);
  });
});
