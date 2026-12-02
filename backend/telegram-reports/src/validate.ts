import { ISSUE_DETAILS_MAX, ISSUE_EXPORT_FORMAT, ISSUE_EXPORT_SCHEMA_VERSION, ISSUE_TYPES, REPORT_SURFACES, type IssueExportDocument, type IssueType, type ReportSurface } from "../../../src/services/issueReports.ts";
import { MAX_ITEMS_PER_REQUEST, RELAY_API_VERSION, isUuid, type SendItem } from "../../../src/services/telegramReports/contract.ts";

/** Strict structural validation of a send request. Nothing is trusted from the client except what passes here. */

export interface ValidReport {
  reportId: string;
  questionId: string;
  createdAt: string;
  updatedAt: string;
  reportedFrom: ReportSurface;
  issueTypes: IssueType[];
  details: string;
  questionSnapshot: Record<string, unknown> | null;
}

export interface ValidRequest {
  installId: string;
  requestId: string;
  allowResendUncertain: boolean;
  app: IssueExportDocument["app"];
  items: SendItem[];
  reports: ValidReport[];
}

export type Validation = { ok: true; value: ValidRequest } | { ok: false; reason: string };

const REPORT_ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const fail = (reason: string): Validation => ({ ok: false, reason });

function isoMs(v: unknown): number | null {
  if (typeof v !== "string" || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) ? t : null;
}

export function validateSendRequest(body: unknown): Validation {
  if (!isObj(body)) return fail("body_not_object");
  if (body.apiVersion !== RELAY_API_VERSION) return fail("unsupported_api_version");
  if (!isUuid(body.installId)) return fail("bad_install_id");
  if (!isUuid(body.requestId)) return fail("bad_request_id");
  if (typeof body.allowResendUncertain !== "boolean") return fail("bad_allow_resend");
  const doc = body.document;
  if (!isObj(doc) || doc.format !== ISSUE_EXPORT_FORMAT || doc.schemaVersion !== ISSUE_EXPORT_SCHEMA_VERSION) return fail("bad_document");
  const app = doc.app;
  if (!isObj(app) || (app.language !== "bn" && app.language !== "en") || typeof app.appVersion !== "string" || app.appVersion.length > 32
    || typeof app.platform !== "string" || app.platform.length > 16 || !Number.isInteger(app.dbSchemaVersion)) return fail("bad_app_meta");
  if (!Array.isArray(doc.reports) || !Array.isArray(body.items)) return fail("bad_lists");
  const n = doc.reports.length;
  if (n < 1 || n > MAX_ITEMS_PER_REQUEST || body.items.length !== n || doc.reportCount !== n) return fail("bad_counts");

  const reports: ValidReport[] = [];
  for (const raw of doc.reports) {
    if (!isObj(raw)) return fail("bad_report");
    const { reportId, questionId, details } = raw;
    if (typeof reportId !== "string" || !REPORT_ID_RE.test(reportId)) return fail("bad_report_id");
    if (typeof questionId !== "string" || questionId.length < 1 || questionId.length > 128) return fail("bad_question_id");
    if (typeof details !== "string" || details.length > ISSUE_DETAILS_MAX) return fail("bad_details");
    if (!REPORT_SURFACES.includes(raw.reportedFrom as ReportSurface)) return fail("bad_surface");
    if (!Array.isArray(raw.issueTypes) || raw.issueTypes.length < 1 || raw.issueTypes.length > ISSUE_TYPES.length
      || !raw.issueTypes.every((t) => ISSUE_TYPES.includes(t as IssueType)) || new Set(raw.issueTypes).size !== raw.issueTypes.length) return fail("bad_issue_types");
    if (isoMs(raw.createdAt) === null || isoMs(raw.updatedAt) === null) return fail("bad_timestamps");
    const snap = raw.questionSnapshot;
    if (snap !== null && (!isObj(snap) || typeof snap.id !== "string")) return fail("bad_snapshot");
    reports.push({
      reportId, questionId, createdAt: raw.createdAt as string, updatedAt: raw.updatedAt as string,
      reportedFrom: raw.reportedFrom as ReportSurface, issueTypes: raw.issueTypes as IssueType[], details,
      questionSnapshot: snap as Record<string, unknown> | null
    });
  }
  if (new Set(reports.map((r) => r.reportId)).size !== n) return fail("duplicate_report_ids");

  const items: SendItem[] = [];
  for (let i = 0; i < n; i++) {
    const it = body.items[i];
    if (!isObj(it) || typeof it.reportId !== "string" || !Number.isSafeInteger(it.revision) || (it.revision as number) <= 0 || typeof it.isUpdate !== "boolean") return fail("bad_item");
    // Items must describe the document's reports one-to-one, in order, and the revision must be that report's own updatedAt.
    if (it.reportId !== reports[i].reportId || it.revision !== isoMs(reports[i].updatedAt)) return fail("item_mismatch");
    items.push({ reportId: it.reportId, revision: it.revision as number, isUpdate: it.isUpdate });
  }
  return {
    ok: true,
    value: {
      installId: (body.installId as string).toLowerCase(), requestId: body.requestId as string,
      allowResendUncertain: body.allowResendUncertain,
      app: { appVersion: app.appVersion as string, platform: app.platform as string, language: app.language as "bn" | "en", dbSchemaVersion: app.dbSchemaVersion as number },
      items, reports
    }
  };
}
