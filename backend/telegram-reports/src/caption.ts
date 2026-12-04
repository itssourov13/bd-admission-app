import { ISSUE_EXPORT_SCHEMA_VERSION, ISSUE_EXPORT_FORMAT, serializeIssueExport, type IssueExportDocument } from "../../../src/services/issueReports.ts";
import { TELEGRAM_CAPTION_MAX } from "../../../src/services/telegramReports/contract.ts";
import type { ValidReport, ValidRequest } from "./validate.ts";

/** Plain-text caption (no parse_mode) and the JSON document posted to Telegram. */

/** One line, no control characters, bounded length. Telegram would linkify @mentions/URLs, so user notes never enter the caption. */
export function clean(text: string, max: number): string {
  const flat = text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Short origin of the question, taken from the snapshot (institution + year, or the Library source title). */
export function sourceLine(report: ValidReport): string {
  const snap = report.questionSnapshot;
  const appearances = snap && Array.isArray(snap.appearances) ? snap.appearances : [];
  const a = appearances[0] as Record<string, unknown> | undefined;
  if (a && typeof a === "object") {
    const parts = [a.institutionCode, a.year, a.unit, a.session]
      .filter((p): p is string | number => (typeof p === "string" && p !== "") || typeof p === "number")
      .map((p) => clean(String(p), 24));
    if (parts.length) return parts.join(" ");
  }
  const src = snap && typeof snap.source === "object" && snap.source ? (snap.source as Record<string, unknown>) : null;
  const title = src && (typeof src.title === "string" && src.title ? src.title : typeof src.filename === "string" ? src.filename : "");
  return title ? clean(title, 48) : "";
}

export function buildCaption(request: Pick<ValidRequest, "app">, reports: readonly ValidReport[], updates: ReadonlySet<string>): string {
  const n = reports.length;
  const updateCount = reports.filter((r) => updates.has(r.reportId)).length;
  const lines: string[] = [];
  if (n === 1) {
    const r = reports[0];
    lines.push(`BD Admission — question issue report${updates.has(r.reportId) ? " (UPDATE of an earlier report)" : ""}`);
    lines.push(`Report: ${clean(r.reportId, 64)}`);
    lines.push(`Question: ${clean(r.questionId, 80)}`);
    lines.push(`Issues: ${r.issueTypes.join(", ")}`);
    const src = sourceLine(r);
    if (src) lines.push(`Source: ${src}`);
    if (r.details) lines.push("Reporter note: included in the JSON");
  } else {
    lines.push(`BD Admission — ${n} question issue reports${updateCount ? ` (${updateCount} update${updateCount === 1 ? "" : "s"})` : ""}`);
    reports.forEach((r, i) => {
      const src = sourceLine(r);
      lines.push(`${i + 1}. ${clean(r.questionId, 60)} — ${r.issueTypes.join(", ")}${src ? ` — ${src}` : ""}${updates.has(r.reportId) ? " [update]" : ""}`);
    });
  }
  const footer = [`App ${clean(request.app.appVersion, 16)} · ${clean(request.app.platform, 12)} · ${request.app.language}`, "Full question snapshot and note: see the attached JSON."];
  // Trim the list, never the footer, so the caption always fits Telegram's limit.
  const reserve = footer.join("\n").length + 1;
  let body = lines.join("\n");
  if (body.length + 1 + reserve > TELEGRAM_CAPTION_MAX) {
    const kept: string[] = [];
    let used = 0;
    const room = TELEGRAM_CAPTION_MAX - reserve - 24;
    for (const line of lines) {
      if (used + line.length + 1 > room) break;
      kept.push(line);
      used += line.length + 1;
    }
    const hidden = lines.length - kept.length;
    body = `${kept.join("\n")}\n… and ${hidden} more line${hidden === 1 ? "" : "s"}`;
  }
  return `${body}\n${footer.join("\n")}`.slice(0, TELEGRAM_CAPTION_MAX);
}

/** The posted document uses the SAME schema as the manual JSON export (format/schemaVersion unchanged), limited to the reports being sent. */
export function buildDocument(request: Pick<ValidRequest, "app">, reports: readonly ValidReport[], now: number): { json: string; document: IssueExportDocument } {
  const document = {
    format: ISSUE_EXPORT_FORMAT,
    schemaVersion: ISSUE_EXPORT_SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    app: request.app,
    reportCount: reports.length,
    reports: reports.map((r) => ({
      reportId: r.reportId, questionId: r.questionId, createdAt: r.createdAt, updatedAt: r.updatedAt, reportedFrom: r.reportedFrom,
      issueTypes: [...r.issueTypes], details: r.details, questionSnapshot: r.questionSnapshot
    }))
  } as unknown as IssueExportDocument;
  return { json: serializeIssueExport(document), document };
}
