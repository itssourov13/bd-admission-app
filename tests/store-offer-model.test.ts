import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildOfferView, buildOfferViews, categoriesOf, filterOfferViews, formatBytes, groupOfferViews, NETWORK_ACTIONS, openTargetFor, overallFraction,
  type OfferContext
} from "../src/features/store/offerModel.ts";
import { fallbackOfferTitle } from "../src/features/store/fallbackNames.ts";
import type { StoreInstall } from "../src/repositories/store.ts";
import type { ActiveJob } from "../src/services/store/jobs.ts";
import type { CatalogueOffer } from "../src/services/store/types.ts";

const H = "a".repeat(64);
const offer = (o: Partial<CatalogueOffer> = {}): CatalogueOffer => ({
  offerId: "ju", offerKind: "university_collection", status: "available", category: "varsity", title: { en: "JU", bn: "জাবি" }, sortOrder: 10, version: 2,
  manifest: { sha256: H, bytes: 10 }, fingerprint: "f2", questionCount: 100, packCount: 3, totalBytes: 5000, assetCount: 4, institutionIds: ["ju"], access: "public", ...o
});
const install = (o: Partial<StoreInstall> = {}): StoreInstall => ({
  offerId: "ju", offerKind: "university_collection", state: "installed", origin: "store", version: 2, fingerprint: "f2", manifestSha256: H, manifestJson: null,
  targetVersion: null, assetsState: "complete", questionCount: 100, bytes: 5000, stage: null, errorCode: null, errorDetail: null, installedAt: 1, updatedAt: 1, ...o
});
const ctx = (o: Partial<OfferContext> = {}): OfferContext => ({ configured: true, active: null, queue: [], outcomes: {}, ...o });
const job = (o: Partial<ActiveJob> = {}): ActiveJob => ({ offerId: "ju", op: "install", phase: "downloading", done: 0, total: 0, bytesDone: 0, bytesTotal: 0, cancelling: false, ...o });
const view = (off: CatalogueOffer | null, inst: StoreInstall | null, c: Partial<OfferContext> = {}) => buildOfferView("ju", off, inst, ctx(c));

test("catalogue-only states: available, coming soon, unavailable", () => {
  const a = view(offer(), null);
  assert.equal(a.state, "available"); assert.deepEqual(a.actions, ["install"]); assert.equal(a.usableOffline, false); assert.equal(a.open, null); assert.equal(a.section, "available");
  const soon = view(offer({ status: "coming_soon", version: undefined, manifest: undefined }), null);
  assert.equal(soon.state, "coming_soon"); assert.deepEqual(soon.actions, []); assert.equal(soon.section, "later");
  const gone = view(offer({ status: "unavailable" }), null);
  assert.equal(gone.state, "unavailable"); assert.deepEqual(gone.actions, []);
});

test("installed offers work offline, can be opened or removed, and expose their counts", () => {
  const v = view(offer(), install());
  assert.equal(v.state, "installed"); assert.equal(v.usableOffline, true); assert.deepEqual(v.actions, ["open", "remove"]);
  assert.deepEqual(v.open, { path: "/(tabs)/varsity", params: { institution: "ju" } });
  assert.equal(v.section, "installed"); assert.equal(v.questionCount, 100); assert.equal(v.installedVersion, 2); assert.equal(v.availableVersion, 2);
});

test("update available: newer content, resumable (paused) and retryable (failed) update attempts", () => {
  const newer = offer({ version: 3, fingerprint: "f3" });
  const plain = view(newer, install());
  assert.equal(plain.state, "update_available"); assert.equal(plain.actions[0], "update"); assert.equal(plain.section, "updates"); assert.equal(plain.note, null); assert.equal(plain.usableOffline, true);
  const paused = view(newer, install({ errorCode: "cancelled" }));
  assert.equal(paused.actions[0], "resume"); assert.equal(paused.note, "update_paused");
  const failed = view(newer, install({ errorCode: "network", errorDetail: "offline" }));
  assert.equal(failed.actions[0], "retry"); assert.equal(failed.note, "update_failed"); assert.deepEqual(failed.error, { code: "network", message: "offline", fromOutcome: false });
  assert.ok(failed.actions.includes("open"), "the old version stays usable while an update is pending");
});

test("adopted content with unknown version is an update only when the catalogue content differs", () => {
  assert.equal(view(offer({ fingerprint: "f2" }), install({ origin: "legacy_bundle", version: null, fingerprint: "f2" })).state, "installed");
  // Adopted rows carry no manifest hash; with no comparable fingerprint the published manifest is treated as different content.
  assert.equal(view(offer({ fingerprint: "f9" }), install({ origin: "legacy_bundle", version: null, fingerprint: null, manifestSha256: null })).state, "update_available");
});

test("assets incomplete: figures can be re-downloaded while the questions keep working", () => {
  const v = view(offer(), install({ assetsState: "incomplete" }));
  assert.equal(v.state, "assets_incomplete"); assert.deepEqual(v.actions, ["download_figures", "open", "remove"]); assert.equal(v.usableOffline, true); assert.equal(v.section, "installed");
});

test("failed vs paused fresh installs, and an interrupted row without a running job", () => {
  const failed = view(offer(), install({ state: "failed", errorCode: "hash_mismatch", errorDetail: "corrupt" }));
  assert.equal(failed.state, "failed"); assert.deepEqual(failed.actions, ["retry", "remove"]); assert.equal(failed.error?.code, "hash_mismatch"); assert.equal(failed.usableOffline, false);
  for (const code of ["cancelled", "interrupted"]) {
    const p = view(offer(), install({ state: "failed", errorCode: code }));
    assert.equal(p.state, "paused", code); assert.deepEqual(p.actions, ["resume", "remove"]);
  }
  assert.equal(view(offer(), install({ state: "installing" })).state, "paused", "an `installing` row with no live job is resumable, never shown as running");
});

test("removed offers can be reinstalled only while the catalogue still offers them", () => {
  const r = view(offer(), install({ state: "removed" }));
  assert.equal(r.state, "removed"); assert.deepEqual(r.actions, ["reinstall"]); assert.equal(r.usableOffline, false);
  assert.deepEqual(view(offer({ status: "unavailable" }), install({ state: "removed" })).actions, []);
});

test("live jobs: queued, working with progress, cancelling, update-in-place and removal", () => {
  const q = view(offer(), null, { queue: ["ju"] });
  assert.equal(q.state, "queued"); assert.deepEqual(q.actions, ["cancel"]);
  const w = view(offer(), null, { active: job({ phase: "downloading", done: 2, total: 4, bytesDone: 500, bytesTotal: 1000 }) });
  assert.equal(w.state, "working"); assert.deepEqual(w.actions, ["cancel"]); assert.equal(w.progress?.op, "install");
  assert.ok(w.progress!.fraction! > 0.03 && w.progress!.fraction! < 0.7);
  assert.deepEqual(view(offer(), null, { active: job({ cancelling: true }) }).actions, [], "no second cancel while stopping");
  const upd = view(offer({ version: 3, fingerprint: "f3" }), install(), { active: job() });
  assert.equal(upd.progress?.op, "update"); assert.equal(upd.section, "updates"); assert.equal(upd.usableOffline, true); assert.ok(upd.open);
  const rm = view(offer(), install(), { active: job({ op: "remove", phase: "removing" }) });
  assert.equal(rm.progress?.op, "remove"); assert.equal(rm.progress?.fraction, null); assert.deepEqual(rm.actions, [], "removal is one short step and cannot be cancelled");
  assert.equal(view(offer(), null, { active: job({ offerId: "other" }) }).state, "available", "another offer's job does not leak onto this one");
});

test("progress is monotonic across phases", () => {
  const seq = [
    { phase: "manifest", done: 1, total: 1, bytesDone: 0, bytesTotal: 0 }, { phase: "downloading", done: 0, total: 4, bytesDone: 0, bytesTotal: 400 },
    { phase: "downloading", done: 4, total: 4, bytesDone: 400, bytesTotal: 400 }, { phase: "verifying", done: 0, total: 3, bytesDone: 0, bytesTotal: 0 },
    { phase: "verifying", done: 3, total: 3, bytesDone: 0, bytesTotal: 0 }, { phase: "importing", done: 1, total: 3, bytesDone: 0, bytesTotal: 0 },
    { phase: "importing", done: 3, total: 3, bytesDone: 0, bytesTotal: 0 }, { phase: "finishing", done: 0, total: 1, bytesDone: 0, bytesTotal: 0 }
  ] as const;
  const f = seq.map((s) => overallFraction({ op: "install", ...s })!);
  for (let i = 1; i < f.length; i++) assert.ok(f[i]! >= f[i - 1]!, `step ${i}: ${f[i]} >= ${f[i - 1]}`);
  assert.ok(f.every((x) => x >= 0 && x <= 1));
  assert.equal(overallFraction({ op: "install", phase: "downloading", done: 0, total: 0, bytesDone: 0, bytesTotal: 0 }), 0.03, "no work known yet is the start of the phase, not NaN");
});

test("finished-job failures surface once; a student-requested stop is not an error; success clears nothing else", () => {
  const bad = view(offer(), null, { outcomes: { ju: { ok: false, action: "install", code: "network", message: "offline", at: 1 } } });
  assert.deepEqual(bad.error, { code: "network", message: "offline", fromOutcome: true }); assert.equal(bad.state, "available");
  assert.equal(view(offer(), null, { outcomes: { ju: { ok: false, action: "install", code: "cancelled", at: 1 } } }).error, null);
  assert.equal(view(offer(), install(), { outcomes: { ju: { ok: true, action: "update", at: 1 } } }).error, null);
  const removeFailed = view(offer(), install(), { outcomes: { ju: { ok: false, action: "remove", code: "import_failed", message: "x", at: 1 } } });
  assert.equal(removeFailed.state, "installed"); assert.equal(removeFailed.error?.fromOutcome, true);
  assert.equal(view(offer(), null, { queue: ["ju"], outcomes: { ju: { ok: false, action: "install", code: "network", at: 1 } } }).error, null, "no stale error while a retry is queued");
});

test("unconfigured Store: every network action is flagged, local actions stay available", () => {
  const v = view(offer(), null, { configured: false });
  assert.equal(v.blockedReason, "not_configured"); assert.ok(v.actions.every((a) => NETWORK_ACTIONS.has(a)));
  const inst = view(offer(), install(), { configured: false });
  assert.equal(inst.blockedReason, "not_configured"); assert.deepEqual(inst.actions.filter((a) => !NETWORK_ACTIONS.has(a)), ["open", "remove"]);
  assert.equal(view(offer(), null).blockedReason, null);
});

test("adopted offers missing from the catalogue use the fallback table and never invent metadata", () => {
  const v = buildOfferView("cu", null, install({ offerId: "cu", origin: "legacy_bundle", questionCount: 321, bytes: 0 }), ctx());
  assert.equal(v.inCatalogue, false); assert.equal(v.title.en, "University of Chittagong (CU)"); assert.ok(v.title.bn.length > 0);
  assert.equal(v.state, "installed"); assert.deepEqual(v.actions, ["open", "remove"]); assert.equal(v.questionCount, 321); assert.equal(v.availableVersion, null);
  assert.deepEqual(v.open, { path: "/(tabs)/varsity" });
  const unknown = buildOfferView("mystery", null, install({ offerId: "mystery" }), ctx());
  assert.deepEqual(unknown.title, { en: "mystery", bn: "mystery" });
  assert.equal(fallbackOfferTitle("nope"), null);
  const book = buildOfferView("aspect-ru-verified-sets", null, install({ offerId: "aspect-ru-verified-sets", offerKind: "publisher_book" }), ctx());
  assert.equal(book.category, "books"); assert.deepEqual(book.open, { path: "/library" });
  const failed = buildOfferView("cu", null, install({ offerId: "cu", state: "failed", errorCode: "network" }), ctx());
  assert.deepEqual(failed.actions, ["remove"], "without a catalogue entry nothing can be retried");
  assert.equal(buildOfferView("cu", offer({ offerId: "cu", title: { en: "Catalogue CU", bn: "ক্যাটালগ" } }), null, ctx()).title.en, "Catalogue CU", "the signed catalogue always wins over the fallback");
});

test("list building: catalogue + off-catalogue installs, removed orphans hidden, sorted, grouped, filtered", () => {
  const offers = [
    offer({ offerId: "du", sortOrder: 30, title: { en: "Dhaka", bn: "ঢাবি" } }),
    offer({ offerId: "ju", sortOrder: 10, version: 3, fingerprint: "f3" }),
    offer({ offerId: "medical", offerKind: "university_collection", category: "medical", status: "coming_soon", sortOrder: 200, title: { en: "Medical", bn: "মেডিকেল" }, version: undefined, manifest: undefined }),
    offer({ offerId: "book", offerKind: "publisher_book", category: "books", sortOrder: 100, title: { en: "ASPECT book", bn: "অ্যাসপেক্ট" }, institutionIds: [] })
  ];
  const installs = [install({ offerId: "ju" }), install({ offerId: "cu", origin: "legacy_bundle" }), install({ offerId: "ghost", state: "removed" })];
  const views = buildOfferViews(offers, installs, ctx());
  assert.deepEqual(views.map((v) => v.offerId), ["ju", "du", "book", "medical", "cu"], "sorted by catalogue order; off-catalogue offers after");
  assert.ok(!views.some((v) => v.offerId === "ghost"));
  assert.deepEqual(groupOfferViews(views).map((g) => [g.section, g.offers.map((o) => o.offerId)]), [
    ["updates", ["ju"]], ["installed", ["cu"]], ["available", ["du", "book"]], ["later", ["medical"]]
  ]);
  assert.deepEqual(categoriesOf(views), ["varsity", "medical", "books"]);
  assert.deepEqual(filterOfferViews(views, { category: "books" }).map((v) => v.offerId), ["book"]);
  assert.deepEqual(filterOfferViews(views, { text: "  dhaka " }).map((v) => v.offerId), ["du"]);
  assert.deepEqual(filterOfferViews(views, { text: "মেডিকেল" }).map((v) => v.offerId), ["medical"]);
  assert.equal(filterOfferViews(views, { category: "all", text: "" }).length, views.length);
});

test("open targets and size formatting", () => {
  assert.deepEqual(openTargetFor("university_collection", "varsity", ["a", "b"]), { path: "/(tabs)/varsity", params: { institution: "a" } });
  assert.deepEqual(openTargetFor("university_collection", "varsity", []), { path: "/(tabs)/varsity" });
  assert.deepEqual(openTargetFor("university_collection", "medical", []), { path: "/(tabs)/medical" });
  assert.deepEqual(openTargetFor("publisher_book", "books", []), { path: "/library" });
  assert.deepEqual(openTargetFor("university_collection", "varsity", ["hstu-unverified-bank"]), { path: "/(tabs)/varsity", params: { institution: "hstu-unverified-bank" } });
  assert.equal(formatBytes(0), "0 B"); assert.equal(formatBytes(900), "900 B"); assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1048576), "5.0 MB"); assert.equal(formatBytes(120 * 1048576), "120 MB"); assert.equal(formatBytes(3 * 1073741824), "3.0 GB");
  assert.equal(formatBytes(Number.NaN), "0 B");
});
