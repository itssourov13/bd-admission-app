// Pure presentation model for Store offers (docs/STORE_IMPLEMENTATION_PLAN.md §3.6). No React, no I/O.
//
// It does NOT re-implement installer decisions: the base state comes from the installer's own `offerStatusView()` (catalogue + local install
// row), and the live job controller state (active / queued / outcome) is layered on top. Screens render an OfferView and call the matching
// storeJobs method for each action; they never inspect install rows themselves.
import type { StoreInstall } from "../../repositories/store.ts";
import { offerStatusView } from "../../services/store/installer.ts";
import type { ActiveJob, JobPhase, OfferOutcome } from "../../services/store/jobs.ts";
import type { CatalogueOffer, LocalizedText, OfferCategory, OfferKind } from "../../services/store/types.ts";
import { fallbackOfferTitle } from "./fallbackNames.ts";

export type OfferState =
  | "available" | "installed" | "update_available" | "queued" | "working" | "paused" | "failed"
  | "assets_incomplete" | "removed" | "unavailable" | "coming_soon";

export type OfferAction = "install" | "update" | "resume" | "retry" | "remove" | "cancel" | "reinstall" | "download_figures" | "open";
export type OfferSection = "updates" | "installed" | "available" | "later";
export type OfferNote = "update_paused" | "update_failed";

/** Actions that cannot work without the Store backend (everything else is purely local). */
export const NETWORK_ACTIONS: ReadonlySet<OfferAction> = new Set<OfferAction>(["install", "update", "resume", "retry", "reinstall", "download_figures"]);

/** Error codes the installer records for a stop the student (or the OS) caused: the offer is simply paused, not broken. */
const RESUMABLE_CODES: ReadonlySet<string> = new Set(["cancelled", "interrupted"]);

export interface OfferProgress {
  op: "install" | "update" | "remove";
  phase: JobPhase;
  /** 0..1 across the whole operation, or null while the amount of work is not known yet. */
  fraction: number | null;
  done: number;
  total: number;
  bytesDone: number;
  bytesTotal: number;
  cancelling: boolean;
}

export interface OfferError { code: string; message: string | null; /** True when it came from this session's finished job (can be dismissed). */ fromOutcome: boolean }
export interface OpenTarget { path: string; params?: Record<string, string> }

export interface OfferView {
  offerId: string;
  kind: OfferKind;
  category: OfferCategory;
  title: LocalizedText;
  subtitle: LocalizedText | null;
  description: LocalizedText | null;
  /** False for an adopted offer that has no entry in the cached catalogue (title comes from the fallback table). */
  inCatalogue: boolean;
  state: OfferState;
  section: OfferSection;
  /** Installed content is on this device and works without a network. */
  usableOffline: boolean;
  questionCount: number;
  packCount: number;
  assetCount: number;
  bytes: number;
  installedVersion: number | null;
  availableVersion: number | null;
  institutionIds: readonly string[];
  /** Brand-registry publisher id for a publisher_book offer (identity/logo come from the registry, never from app code). */
  publisherId: string | null;
  sortOrder: number;
  progress: OfferProgress | null;
  /** Ordered; the first entry is the primary action. */
  actions: OfferAction[];
  note: OfferNote | null;
  error: OfferError | null;
  /** Network actions are disabled with this reason (the Store is not configured in this build). */
  blockedReason: "not_configured" | null;
  open: OpenTarget | null;
}

export interface OfferContext {
  configured: boolean;
  active: ActiveJob | null;
  queue: readonly string[];
  outcomes: Readonly<Record<string, OfferOutcome>>;
}

// ---- progress -------------------------------------------------------------------------------------------------------------
const clamp01 = (n: number) => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);
const PHASE_SPAN: Record<string, [number, number]> = {
  manifest: [0, 0.03], downloading: [0.03, 0.7], verifying: [0.7, 0.78], importing: [0.78, 0.98], finishing: [0.98, 1]
};

/** One monotonic 0..1 value across the phases, so the bar never jumps backwards when a new phase starts. */
export function overallFraction(job: Pick<ActiveJob, "op" | "phase" | "done" | "total" | "bytesDone" | "bytesTotal">): number | null {
  if (job.op === "remove" || job.phase === "removing" || job.phase === "waiting") return null;
  const span = PHASE_SPAN[job.phase];
  if (!span) return null;
  let within: number | null;
  if (job.phase === "downloading") within = job.bytesTotal > 0 ? job.bytesDone / job.bytesTotal : job.total > 0 ? job.done / job.total : 0;
  else if (job.phase === "verifying" || job.phase === "importing") within = job.total > 0 ? job.done / job.total : 0;
  else within = job.phase === "finishing" ? 0.5 : 0;
  return span[0] + (span[1] - span[0]) * clamp01(within ?? 0);
}

// ---- formatting helpers (digits are localised by the caller) ----------------------------------------------------------------
/** "812 KB", "12.4 MB", "1.3 GB". Latin digits; the screen passes the string through its digit localiser. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  const mb = bytes / (1024 * 1024);
  if (mb < 1024) return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

// ---- state derivation -------------------------------------------------------------------------------------------------------
function baseState(offer: CatalogueOffer | null, install: StoreInstall | null): OfferState {
  if (offer) {
    switch (offerStatusView(offer, install)) {
      case "coming_soon": return "coming_soon";
      case "unavailable": return "unavailable";
      case "not_installed": return "available";
      case "installing": return "paused"; // a row left `installing` without a running job was interrupted; recovery will mark it failed
      case "installed": return "installed";
      case "update_available": return "update_available";
      case "assets_incomplete": return "assets_incomplete";
      case "removed": return "removed";
      case "failed": return RESUMABLE_CODES.has(install?.errorCode ?? "") ? "paused" : "failed";
    }
  }
  if (!install) return "unavailable";
  switch (install.state) {
    case "installed": return install.assetsState === "incomplete" ? "assets_incomplete" : "installed";
    case "failed": return RESUMABLE_CODES.has(install.errorCode ?? "") ? "paused" : "failed";
    case "installing": return "paused";
    case "removed": return "removed";
  }
}

const SECTION_OF: Record<OfferState, OfferSection> = {
  update_available: "updates", installed: "installed", assets_incomplete: "installed",
  available: "available", paused: "available", failed: "available", removed: "available", queued: "available", working: "available",
  unavailable: "later", coming_soon: "later"
};

/**
 * Where the "Open" action leads for an installed offer: the content the student can now practise or read.
 * A varsity offer opens the Varsity tab with its university already selected (`institution` = stored institution id; the tab resolves
 * the parent-university group, so internal bank variants stay merged). The former intermediate institution screen duplicated that view
 * (practice, Standard Exam and papers) without the university filter, so it was removed (ADR-076).
 */
export function openTargetFor(kind: OfferKind, category: OfferCategory, institutionIds: readonly string[]): OpenTarget {
  if (kind === "publisher_book" || category === "books") return { path: "/library" };
  if (institutionIds.length >= 1 && category === "varsity") return { path: "/(tabs)/varsity", params: { institution: institutionIds[0]! } };
  return { path: category === "medical" ? "/(tabs)/medical" : "/(tabs)/varsity" };
}

function actionsFor(state: OfferState, note: OfferNote | null, hasOffer: boolean, offerAvailable: boolean, op: OfferProgress | null): OfferAction[] {
  switch (state) {
    case "available": return hasOffer && offerAvailable ? ["install"] : [];
    case "installed": return ["open", "remove"];
    case "update_available": return [note === "update_paused" ? "resume" : note === "update_failed" ? "retry" : "update", "open", "remove"];
    case "assets_incomplete": return hasOffer ? ["download_figures", "open", "remove"] : ["open", "remove"];
    case "queued": return ["cancel"];
    case "working": return op && op.op !== "remove" && !op.cancelling ? ["cancel"] : [];
    case "paused": return hasOffer ? ["resume", "remove"] : ["remove"];
    case "failed": return hasOffer ? ["retry", "remove"] : ["remove"];
    case "removed": return hasOffer && offerAvailable ? ["reinstall"] : [];
    case "unavailable": case "coming_soon": return [];
  }
}

export function buildOfferView(offerId: string, offer: CatalogueOffer | null, install: StoreInstall | null, ctx: OfferContext): OfferView {
  const kind: OfferKind = offer?.offerKind ?? install?.offerKind ?? "university_collection";
  const category: OfferCategory = offer?.category ?? (kind === "publisher_book" ? "books" : "varsity");
  const title: LocalizedText = offer?.title ?? fallbackOfferTitle(offerId) ?? { en: offerId, bn: offerId };
  const usable = install?.state === "installed";
  const job = ctx.active?.offerId === offerId ? ctx.active : null;
  const queued = !job && ctx.queue.includes(offerId);
  const outcome = ctx.outcomes[offerId] ?? null;

  let state = baseState(offer, install);
  const settledState = state;
  if (job) state = "working"; else if (queued) state = "queued";

  let note: OfferNote | null = null;
  if (settledState === "update_available" && install?.errorCode) note = RESUMABLE_CODES.has(install.errorCode) ? "update_paused" : "update_failed";

  const progress: OfferProgress | null = job ? {
    op: job.op === "remove" ? "remove" : usable ? "update" : "install", phase: job.phase, fraction: overallFraction(job),
    done: job.done, total: job.total, bytesDone: job.bytesDone, bytesTotal: job.bytesTotal, cancelling: job.cancelling
  } : null;

  let error: OfferError | null = null;
  if (state !== "working" && state !== "queued") {
    if ((settledState === "failed" || settledState === "paused" || note) && install?.errorCode) {
      error = { code: install.errorCode, message: install.errorDetail, fromOutcome: false };
    } else if (outcome && !outcome.ok && outcome.code !== "cancelled") {
      error = { code: outcome.code ?? "failed", message: outcome.message ?? null, fromOutcome: true };
    }
  }

  const institutionIds = offer?.institutionIds ?? [];
  const offerAvailable = offer?.status === "available";
  return {
    offerId, kind, category, title,
    subtitle: offer?.subtitle ?? null, description: offer?.description ?? null,
    inCatalogue: offer !== null,
    // A running/queued job keeps the offer in the section its settled state belongs to (an installed offer being updated stays installed).
    state, section: SECTION_OF[state === "working" || state === "queued" ? (usable ? settledState : "available") : state],
    usableOffline: usable,
    questionCount: offer?.questionCount ?? install?.questionCount ?? 0,
    packCount: offer?.packCount ?? 0,
    assetCount: offer?.assetCount ?? 0,
    bytes: offer?.totalBytes ?? install?.bytes ?? 0,
    installedVersion: install?.version ?? null,
    availableVersion: offer?.version ?? null,
    institutionIds, publisherId: offer?.publisherId ?? null, sortOrder: offer?.sortOrder ?? 1000,
    progress, actions: actionsFor(state, note, offer !== null, offerAvailable, progress), note, error,
    blockedReason: ctx.configured ? null : "not_configured",
    open: usable ? openTargetFor(kind, category, institutionIds) : null
  };
}

/**
 * Every offer the student should see: the whole cached catalogue, plus adopted/installed offers the catalogue no longer lists.
 * An offer-less install that is merely `removed` has nothing to show or do, so it is left out.
 */
export function buildOfferViews(offers: readonly CatalogueOffer[], installs: readonly StoreInstall[], ctx: OfferContext): OfferView[] {
  const byInstall = new Map(installs.map((i) => [i.offerId, i] as const));
  const views: OfferView[] = offers.map((o) => buildOfferView(o.offerId, o, byInstall.get(o.offerId) ?? null, ctx));
  const listed = new Set(offers.map((o) => o.offerId));
  for (const i of installs) {
    if (listed.has(i.offerId) || i.state === "removed") continue;
    views.push(buildOfferView(i.offerId, null, i, ctx));
  }
  return views.sort((a, b) => a.sortOrder - b.sortOrder || a.title.en.localeCompare(b.title.en));
}

export interface OfferFilter { text?: string; category?: OfferCategory | "all" }

export function filterOfferViews(views: readonly OfferView[], filter: OfferFilter): OfferView[] {
  const needle = (filter.text ?? "").trim().toLowerCase();
  return views.filter((v) => {
    if (filter.category && filter.category !== "all" && v.category !== filter.category) return false;
    if (!needle) return true;
    return [v.title.en, v.title.bn, v.subtitle?.en, v.subtitle?.bn, v.offerId].some((s) => s?.toLowerCase().includes(needle));
  });
}

export const SECTION_ORDER: readonly OfferSection[] = ["updates", "installed", "available", "later"];

export function groupOfferViews(views: readonly OfferView[]): { section: OfferSection; offers: OfferView[] }[] {
  return SECTION_ORDER.map((section) => ({ section, offers: views.filter((v) => v.section === section) })).filter((g) => g.offers.length > 0);
}

export function categoriesOf(views: readonly OfferView[]): OfferCategory[] {
  const order: OfferCategory[] = ["varsity", "medical", "engineering", "books"];
  return order.filter((c) => views.some((v) => v.category === c));
}

export function localized(text: LocalizedText, lang: "bn" | "en"): string {
  return (lang === "bn" ? text.bn : text.en) || text.en || text.bn;
}
