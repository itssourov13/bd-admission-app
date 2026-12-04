import test from "node:test";
import assert from "node:assert/strict";
import { MemoryStore, type ClaimItem, type DeliveryStore } from "../src/store.ts";
import { PgStore } from "../src/pgStore.ts";
import { INSTALL, OTHER_INSTALL, pgliteDb, uuid } from "./support.ts";

/**
 * One conformance suite, two implementations: MemoryStore (used for fast service tests) and PgStore running its real SQL on
 * PostgreSQL (PGlite). They must agree on every delivery-state transition.
 */
interface Harness { store: DeliveryStore; close(): Promise<void> }
const factories: Record<string, () => Promise<Harness>> = {
  memory: async () => ({ store: new MemoryStore(), close: async () => undefined }),
  postgres: async () => { const { pg, db } = await pgliteDb(); return { store: new PgStore(db, () => 1), close: () => pg.close() }; }
};

const T0 = new Date("2026-12-03T10:00:00.000Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const item = (reportId = "rep1abc", revision = 1000, isUpdate = false): ClaimItem => ({ reportId, revision, isUpdate, questionId: "q-syn-1" });
const states = (c: { state: string }[]) => c.map((x) => x.state);

for (const [name, make] of Object.entries(factories)) {
  const t = (title: string, fn: (s: DeliveryStore) => Promise<void>) => test(`store[${name}]: ${title}`, async () => {
    const h = await make();
    try { await fn(h.store); } finally { await h.close(); }
  });

  t("a revision is claimed once, delivered once, and later claims see it as already sent", async (s) => {
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(1), false, 90, T0)), ["claimed"]);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "sent", messageId: 555 }, at(1));
    const again = await s.claim(INSTALL, [item()], uuid(2), false, 90, at(2));
    assert.deepEqual(again.map((c) => [c.state, c.messageId]), [["sent", 555]]);
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(3), true, 90, at(3))), ["sent"], "even 'allow resend' never reposts a delivered revision");
  });

  t("an edited report is a new revision and is claimable even after the old one was sent", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "sent", messageId: 1 }, at(1));
    assert.deepEqual(states(await s.claim(INSTALL, [item("rep1abc", 2000, true)], uuid(2), false, 90, at(2))), ["claimed"]);
  });

  t("a definite failure can be claimed again without confirmation", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "failed", code: "telegram_rate_limited" }, at(1));
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(2), false, 90, at(2))), ["claimed"]);
  });

  t("two simultaneous requests for one revision: exactly one owns it", async (s) => {
    const [a, b] = await Promise.all([s.claim(INSTALL, [item()], uuid(1), false, 90, T0), s.claim(INSTALL, [item()], uuid(2), false, 90, T0)]);
    assert.deepEqual([...states(a), ...states(b)].sort(), ["claimed", "in_progress"]);
  });

  t("an ambiguous outcome blocks plain retries and only an explicit resend claims it", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "uncertain", code: "telegram_ambiguous" }, at(1));
    const blocked = await s.claim(INSTALL, [item()], uuid(2), false, 90, at(2));
    assert.deepEqual(blocked.map((c) => [c.state, c.code]), [["uncertain", "telegram_ambiguous"]]);
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(3), true, 90, at(3))), ["claimed"]);
  });

  t("a request that died mid-send becomes uncertain when its lease expires, never failed or silently re-sent", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(2), false, 90, at(30))), ["in_progress"]);
    const late = await s.claim(INSTALL, [item()], uuid(3), false, 90, at(120));
    assert.deepEqual(late.map((c) => [c.state, c.code]), [["uncertain", "lease_expired"]]);
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(4), true, 90, at(121))), ["claimed"]);
  });

  t("a confirmed Telegram message id wins even when the lease lapsed before the answer was recorded", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    await s.claim(INSTALL, [item()], uuid(2), false, 90, at(200)); // downgrades the first claim to uncertain
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "sent", messageId: 9 }, at(201));
    assert.deepEqual((await s.claim(INSTALL, [item()], uuid(3), false, 90, at(202))).map((c) => [c.state, c.messageId]), [["sent", 9]]);
  });

  t("a late failure never overwrites a delivered or already-uncertain revision", async (s) => {
    await s.claim(INSTALL, [item()], uuid(1), false, 90, T0);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "sent", messageId: 3 }, at(1));
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "failed", code: "late" }, at(2));
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(2), false, 90, at(3))), ["sent"]);
  });

  t("installations are isolated from each other", async (s) => {
    assert.deepEqual(states(await s.claim(INSTALL, [item()], uuid(1), false, 90, T0)), ["claimed"]);
    assert.deepEqual(states(await s.claim(OTHER_INSTALL, [item()], uuid(2), false, 90, T0)), ["claimed"]);
  });

  t("a multi-item claim answers each item independently and in order", async (s) => {
    await s.claim(INSTALL, [item("rep1abc")], uuid(1), false, 90, T0);
    await s.finish(INSTALL, [{ reportId: "rep1abc", revision: 1000 }], { kind: "sent", messageId: 1 }, at(1));
    const out = await s.claim(INSTALL, [item("rep1abc"), item("rep2abc"), item("rep3abc")], uuid(2), false, 90, at(2));
    assert.deepEqual(out.map((c) => [c.reportId, c.state]), [["rep1abc", "sent"], ["rep2abc", "claimed"], ["rep3abc", "claimed"]]);
  });

  t("rate limits: per installation and global, with a Retry-After that is positive and at most one hour", async (s) => {
    const limits = { perInstallPerHour: 2, globalPerHour: 3 };
    assert.equal((await s.admit(INSTALL, limits, 1, uuid(1), T0)).allowed, true);
    assert.equal((await s.admit(INSTALL, limits, 1, uuid(2), at(10))).allowed, true);
    const denied = await s.admit(INSTALL, limits, 1, uuid(3), at(20));
    assert.equal(denied.allowed, false);
    assert.ok(denied.retryAfterSeconds > 3500 && denied.retryAfterSeconds <= 3600, String(denied.retryAfterSeconds));
    assert.equal((await s.admit(OTHER_INSTALL, limits, 1, uuid(4), at(30))).allowed, true, "another installation is unaffected");
    const global = await s.admit("11111111-1111-4111-8111-111111111111", limits, 1, uuid(5), at(40));
    assert.equal(global.allowed, false, "the global breaker trips at three admitted requests per hour");
    assert.equal((await s.admit(INSTALL, limits, 1, uuid(6), at(3700))).allowed, true, "the window slides");
  });

  t("concurrent admissions cannot exceed the caps (no SELECT/INSERT race, AUD-05)", async (s) => {
    const limits = { perInstallPerHour: 2, globalPerHour: 3 };
    const sameInstall = await Promise.all(Array.from({ length: 8 }, (_, i) => s.admit(INSTALL, limits, 1, uuid(10 + i), at(i))));
    assert.equal(sameInstall.filter((d) => d.allowed).length, 2, "exactly the per-installation cap is admitted");
    const others = await Promise.all(Array.from({ length: 8 }, (_, i) => s.admit(`2222222${i}-2222-4222-8222-222222222222`, limits, 1, uuid(30 + i), at(20 + i))));
    assert.equal(others.filter((d) => d.allowed).length, 1, "the global cap (3) counts the two already admitted, so only one more passes");
  });
}
