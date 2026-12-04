import test from "node:test";
import assert from "node:assert/strict";
import { validateSendRequest } from "../src/validate.ts";
import { buildCaption, clean, sourceLine } from "../src/caption.ts";
import { loadConfig } from "../src/config.ts";
import { MAX_ITEMS_PER_REQUEST, TELEGRAM_CAPTION_MAX, isUuid, uuidV4FromBytes } from "../../../src/services/telegramReports/contract.ts";
import { ISSUE_DETAILS_MAX } from "../../../src/services/issueReports.ts";
import { INSTALL, META, TOKEN, report, sendRequest, snapshot } from "./support.ts";

const reasonOf = (body: unknown) => { const v = validateSendRequest(body); return v.ok ? "ok" : v.reason; };
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

test("validate: a request built by the app's own exporter is accepted and normalised", () => {
  const v = validateSendRequest(sendRequest([report(1), report(2, { details: "বাংলা মন্তব্য" })]));
  assert.ok(v.ok);
  assert.equal(v.value.installId, INSTALL);
  assert.equal(v.value.reports.length, 2);
  assert.equal(v.value.reports[1].details, "বাংলা মন্তব্য");
  assert.deepEqual(v.value.items.map((i) => i.reportId), ["rep1abc", "rep2abc"]);
});

test("validate: structural rejections each name their reason", () => {
  const base = sendRequest([report(1), report(2)]);
  const mut = (fn: (b: any) => void) => { const b = clone(base) as any; fn(b); return reasonOf(b); };
  assert.equal(reasonOf(null), "body_not_object");
  assert.equal(reasonOf([]), "body_not_object");
  assert.equal(mut((b) => { b.apiVersion = 2; }), "unsupported_api_version");
  assert.equal(mut((b) => { b.installId = "not-a-uuid"; }), "bad_install_id");
  assert.equal(mut((b) => { b.requestId = 5; }), "bad_request_id");
  assert.equal(mut((b) => { delete b.allowResendUncertain; }), "bad_allow_resend");
  assert.equal(mut((b) => { b.document.format = "other"; }), "bad_document");
  assert.equal(mut((b) => { b.document.app.language = "fr"; }), "bad_app_meta");
  assert.equal(mut((b) => { b.items.pop(); }), "bad_counts");
  assert.equal(mut((b) => { b.document.reportCount = 9; }), "bad_counts");
  assert.equal(mut((b) => { b.document.reports[0].reportId = "bad id!"; }), "bad_report_id");
  assert.equal(mut((b) => { b.document.reports[0].details = "x".repeat(ISSUE_DETAILS_MAX + 1); }), "bad_details");
  assert.equal(mut((b) => { b.document.reports[0].reportedFrom = "elsewhere"; }), "bad_surface");
  assert.equal(mut((b) => { b.document.reports[0].issueTypes = []; }), "bad_issue_types");
  assert.equal(mut((b) => { b.document.reports[0].issueTypes = ["option", "option"]; }), "bad_issue_types");
  assert.equal(mut((b) => { b.document.reports[0].issueTypes = ["hax"]; }), "bad_issue_types");
  assert.equal(mut((b) => { b.document.reports[0].createdAt = "yesterday-ish"; }), "bad_timestamps");
  assert.equal(mut((b) => { b.document.reports[0].questionSnapshot = { id: 5 }; }), "bad_snapshot");
  assert.equal(mut((b) => { b.document.reports[1].reportId = b.document.reports[0].reportId; b.items[1].reportId = b.items[0].reportId; }), "duplicate_report_ids");
  assert.equal(mut((b) => { b.items[0].revision = 12345; }), "item_mismatch");
  assert.equal(mut((b) => { [b.items[0], b.items[1]] = [b.items[1], b.items[0]]; }), "item_mismatch");
  assert.equal(mut((b) => { b.items[0].isUpdate = "yes"; }), "bad_item");
});

test("validate: item count is bounded and a snapshot may be null", () => {
  const many = Array.from({ length: MAX_ITEMS_PER_REQUEST + 1 }, (_, i) => report(i + 1));
  assert.equal(reasonOf(sendRequest(many)), "bad_counts");
  assert.equal(reasonOf(sendRequest(many.slice(0, MAX_ITEMS_PER_REQUEST))), "ok");
  assert.equal(reasonOf(sendRequest([])), "bad_counts");
  assert.equal(reasonOf(sendRequest([report(1, { snapshot: null })])), "ok");
});

test("caption: single report stays within Telegram's limit, names the issue and never echoes the reporter's note", () => {
  const r = validateSendRequest(sendRequest([report(1, { details: "ping @someone https://evil.example now", issueTypes: ["answer_key", "option"] })]));
  assert.ok(r.ok);
  const caption = buildCaption(r.value, r.value.reports, new Set());
  assert.ok(caption.length <= TELEGRAM_CAPTION_MAX);
  assert.match(caption, /question issue report/);
  assert.match(caption, /Question: q-syn-1/);
  assert.match(caption, /Issues: answer_key, option/);
  assert.match(caption, /Reporter note: included in the JSON/);
  assert.ok(!caption.includes("@someone") && !caption.includes("evil.example"));
  assert.match(caption, /App 0\.1\.15 · android · bn/);
});

test("caption: updates are labelled and a full batch is trimmed but keeps its footer", () => {
  const reports = Array.from({ length: MAX_ITEMS_PER_REQUEST }, (_, i) => report(i + 1, { questionId: `q-very-long-question-identifier-${"x".repeat(40)}-${i}`, issueTypes: ["question_text", "option", "answer_key", "explanation"] }));
  const v = validateSendRequest(sendRequest(reports));
  assert.ok(v.ok);
  const caption = buildCaption(v.value, v.value.reports, new Set(["rep3abc"]));
  assert.ok(caption.length <= TELEGRAM_CAPTION_MAX, `caption ${caption.length}`);
  assert.match(caption, /20 question issue reports \(1 update\)/);
  assert.match(caption, /… and \d+ more line/);
  assert.match(caption, /see the attached JSON\.$/);
  const single = validateSendRequest(sendRequest([report(2)]));
  assert.ok(single.ok);
  assert.match(buildCaption(single.value, single.value.reports, new Set(["rep2abc"])), /\(UPDATE of an earlier report\)/);
});

test("caption helpers: control characters are flattened, long text is cut, source comes from appearances or the book title", () => {
  assert.equal(clean("a\nb\u0000c\t d", 20), "a b c d");
  assert.equal(clean("x".repeat(30), 10).length, 10);
  const withAppearance = validateSendRequest(sendRequest([report(1, { snapshot: snapshot("q", { appearances: [{ institutionCode: "JU", year: 2023, unit: "A" } as never] }) })]));
  assert.ok(withAppearance.ok);
  assert.equal(sourceLine(withAppearance.value.reports[0]), "JU 2023 A");
  const withBook = validateSendRequest(sendRequest([report(1, { snapshot: snapshot("q", { source: { title: "Master QB 2026" } as never }) })]));
  assert.ok(withBook.ok);
  assert.equal(sourceLine(withBook.value.reports[0]), "Master QB 2026");
  assert.equal(META.dbSchemaVersion, 18);
});

test("config: token and destination must be well formed; limits are clamped; thread is optional", () => {
  assert.equal(loadConfig({}), null);
  assert.equal(loadConfig({ TELEGRAM_BOT_TOKEN: "nope", TELEGRAM_CHAT_ID: "@BDAdmissionCommunity" }), null);
  assert.equal(loadConfig({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "BDAdmission" }), null);
  const ok = loadConfig({ TELEGRAM_BOT_TOKEN: ` ${TOKEN} `, TELEGRAM_CHAT_ID: "-1001234567890", TELEGRAM_THREAD_ID: "42", RELAY_PER_INSTALL_PER_HOUR: "5", RELAY_GLOBAL_PER_HOUR: "0" });
  assert.ok(ok);
  assert.equal(ok.botToken, TOKEN);
  assert.equal(ok.threadId, 42);
  assert.equal(ok.perInstallPerHour, 5);
  assert.equal(ok.globalPerHour, 300, "out-of-range values fall back to the default");
  assert.equal(loadConfig({ TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "@BDAdmissionCommunity", TELEGRAM_THREAD_ID: "abc" })!.threadId, null);
});

test("contract: uuid helpers produce RFC 4122 v4 ids", () => {
  const id = uuidV4FromBytes(Array.from({ length: 16 }, (_, i) => i * 17));
  assert.ok(isUuid(id));
  assert.equal(id[14], "4");
  assert.ok("89ab".includes(id[19]));
  assert.ok(!isUuid("nope") && !isUuid(5));
});
