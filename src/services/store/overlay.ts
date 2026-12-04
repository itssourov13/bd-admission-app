// Asset-overlay document: the single contract shared by the publisher (scripts/store/lib.ts), the offline verifier and the installer.
// Pure: no React Native, no I/O. See docs/store/OVERLAYS.md.
//
// An overlay places figures onto the stem / options / explanation of questions that live in a delivered book (a Format-2 archive whose records
// carry no asset references). The figures themselves are ordinary manifest `assets`, keyed by the same logical asset key the overlay uses, so
// they are content-addressed, hash-verified, shared between offers and resolved through services/store/assetResolver.ts. Held assets are part of
// the document (and delivered) but are never referenced by a placement. Option placements are keyed by option id, never by position.
import { isSafeAssetKey, SHA256_RE } from "./paths.ts";
import type { AssetPart, ObjectExt, OverlayPart } from "./types.ts";

export const OVERLAY_FORMAT = 1;

export interface OverlayAssetRecord {
  key: string;
  assetId: string;
  sha256: string;
  bytes: number;
  ext: ObjectExt;
  status: "placed" | "held";
  /** Provisional-status and review metadata copied verbatim from the source overlay (never interpreted by the app). */
  meta?: Record<string, unknown>;
}

export interface OverlayQuestionEntry {
  assetPaths?: string[];
  optionAssetPaths?: Record<string, string[]>;
  explanationAssetPaths?: string[];
}

export interface OverlayDocument {
  format: typeof OVERLAY_FORMAT;
  type: "asset-overlay";
  overlayId: string;
  bookId: string;
  contentVersion: number;
  packageId?: string;
  /** Free-form provenance/status statements carried from the source (placementStatus, statusPolicy, source package, sidecar). */
  provenance?: Record<string, unknown>;
  assets: OverlayAssetRecord[];
  questions: Record<string, OverlayQuestionEntry>;
  counts: { assets: number; placed: number; held: number; questions: number; stem: number; option: number; explanation: number };
}

export interface OverlayCheck { ok: boolean; errors: string[]; value: OverlayDocument | null }

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown, min = 0): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;
const strList = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Counts of the placements a questions map actually contains. */
export function countPlacements(questions: Record<string, OverlayQuestionEntry>): { stem: number; option: number; explanation: number } {
  let stem = 0, option = 0, explanation = 0;
  for (const q of Object.values(questions)) {
    stem += q.assetPaths?.length ?? 0;
    explanation += q.explanationAssetPaths?.length ?? 0;
    for (const list of Object.values(q.optionAssetPaths ?? {})) option += list.length;
  }
  return { stem, option, explanation };
}

/**
 * Validates an overlay document against the manifest it ships in. Every asset must exist in the manifest with the identical hash, size and
 * type; placements may only reference placed assets; held assets are never referenced; counts must match what the document contains.
 */
export function validateOverlay(input: unknown, part: OverlayPart, manifestAssets: readonly AssetPart[]): OverlayCheck {
  const errors: string[] = [];
  const fail = (): OverlayCheck => ({ ok: false, errors, value: null });
  if (!isRec(input)) return { ok: false, errors: ["overlay: expected an object"], value: null };
  if (input.format !== OVERLAY_FORMAT) errors.push("overlay.format: unsupported");
  if (input.type !== "asset-overlay") errors.push("overlay.type: expected 'asset-overlay'");
  if (input.overlayId !== part.overlayId) errors.push("overlay.overlayId differs from the manifest");
  if (input.bookId !== part.bookId) errors.push("overlay.bookId differs from the manifest");
  if (input.contentVersion !== part.contentVersion) errors.push("overlay.contentVersion differs from the manifest");
  if (!Array.isArray(input.assets) || !isRec(input.questions) || !isRec(input.counts)) { errors.push("overlay: assets/questions/counts are required"); return fail(); }

  const byKey = new Map(manifestAssets.map((a) => [a.key, a] as const));
  const records = new Map<string, OverlayAssetRecord>();
  (input.assets as unknown[]).forEach((raw, i) => {
    const p = `overlay.assets[${i}]`;
    if (!isRec(raw)) { errors.push(`${p}: expected an object`); return; }
    if (!isSafeAssetKey(raw.key)) { errors.push(`${p}.key: unsafe or malformed`); return; }
    if (records.has(raw.key)) { errors.push(`${p}.key: duplicate ${raw.key}`); return; }
    if (raw.status !== "placed" && raw.status !== "held") errors.push(`${p}.status: expected placed|held`);
    if (typeof raw.assetId !== "string" || raw.assetId.length === 0) errors.push(`${p}.assetId: invalid`);
    if (typeof raw.sha256 !== "string" || !SHA256_RE.test(raw.sha256)) errors.push(`${p}.sha256: invalid`);
    if (!isInt(raw.bytes, 1)) errors.push(`${p}.bytes: invalid`);
    const m = byKey.get(raw.key);
    if (!m) errors.push(`${p}: ${raw.key} is not an asset of the manifest`);
    else if (m.object.sha256 !== raw.sha256 || m.object.bytes !== raw.bytes || m.object.ext !== raw.ext) errors.push(`${p}: ${raw.key} differs from the manifest asset (hash/size/type)`);
    records.set(raw.key, raw as unknown as OverlayAssetRecord);
  });

  const referenced = new Map<string, number>();
  const refer = (path: unknown, where: string) => {
    if (typeof path !== "string") { errors.push(`${where}: asset path must be a string`); return; }
    const rec = records.get(path);
    if (!rec) errors.push(`${where}: ${path} is not an overlay asset`);
    else if (rec.status !== "placed") errors.push(`${where}: ${path} is held and must not be placed`);
    referenced.set(path, (referenced.get(path) ?? 0) + 1);
  };
  const questions = input.questions as Record<string, unknown>;
  for (const [qid, entry] of Object.entries(questions)) {
    const p = `overlay.questions[${qid}]`;
    if (qid.length === 0 || qid.length > 160 || !isRec(entry)) { errors.push(`${p}: invalid`); continue; }
    if (entry.assetPaths !== undefined) { if (!strList(entry.assetPaths)) errors.push(`${p}.assetPaths: expected strings`); else entry.assetPaths.forEach((x) => refer(x, `${p}.assetPaths`)); }
    if (entry.explanationAssetPaths !== undefined) { if (!strList(entry.explanationAssetPaths)) errors.push(`${p}.explanationAssetPaths: expected strings`); else entry.explanationAssetPaths.forEach((x) => refer(x, `${p}.explanationAssetPaths`)); }
    if (entry.optionAssetPaths !== undefined) {
      if (!isRec(entry.optionAssetPaths)) errors.push(`${p}.optionAssetPaths: expected an object keyed by option id`);
      else for (const [optionId, list] of Object.entries(entry.optionAssetPaths)) { if (optionId.length === 0 || !strList(list)) errors.push(`${p}.optionAssetPaths[${optionId}]: invalid`); else list.forEach((x) => refer(x, `${p}.optionAssetPaths[${optionId}]`)); }
    }
    if (!entry.assetPaths && !entry.explanationAssetPaths && !entry.optionAssetPaths) errors.push(`${p}: has no placements`);
  }
  for (const [key, rec] of records) {
    if (rec.status === "placed" && !referenced.has(key)) errors.push(`overlay: placed asset ${key} has no placement`);
    if (rec.status === "held" && referenced.has(key)) errors.push(`overlay: held asset ${key} is placed`);
  }

  const placed = [...records.values()].filter((r) => r.status === "placed").length;
  const held = records.size - placed;
  const c = input.counts;
  const pl = countPlacements(questions as Record<string, OverlayQuestionEntry>);
  const expect = { assets: records.size, placed, held, questions: Object.keys(questions).length, ...pl };
  for (const [k, v] of Object.entries(expect)) if (c[k] !== v) errors.push(`overlay.counts.${k} is ${String(c[k])}, document contains ${v}`);
  if (part.assetCount !== records.size || part.placedAssetCount !== placed || part.heldAssetCount !== held || part.questionCount !== Object.keys(questions).length) errors.push("overlay counts differ from the manifest");
  if (errors.length > 0) return fail();
  return { ok: true, errors, value: input as unknown as OverlayDocument };
}

/** One SQLite row per question (stable question id -> its three placement lists). */
export function overlayRows(doc: OverlayDocument): { questionId: string; json: string }[] {
  return Object.keys(doc.questions).sort().map((questionId) => ({ questionId, json: JSON.stringify(doc.questions[questionId]) }));
}
