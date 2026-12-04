// Translation-key maps for Store presentation. Typed against the real translation table, so a missing or misspelt key is a compile error,
// and tests/store-i18n.test.ts checks every key exists in both languages with matching placeholders.
import type { TranslationKey } from "../../i18n/translations.ts";
import type { JobPhase } from "../../services/store/jobs.ts";
import type { OfferCategory, OfferKind } from "../../services/store/types.ts";
import type { OfferAction, OfferNote, OfferSection, OfferState, OfferView } from "./offerModel.ts";

export const STATE_LABEL: Record<OfferState, TranslationKey> = {
  available: "store.state.available",
  installed: "store.state.installed",
  update_available: "store.state.update_available",
  queued: "store.state.queued",
  working: "store.state.working",
  paused: "store.state.paused",
  failed: "store.state.failed",
  assets_incomplete: "store.state.assets_incomplete",
  removed: "store.state.removed",
  unavailable: "store.state.unavailable",
  coming_soon: "common.comingSoon"
};

export const ACTION_LABEL: Record<OfferAction, TranslationKey> = {
  install: "store.action.install", update: "store.action.update", resume: "store.action.resume", retry: "store.action.retry",
  remove: "store.action.remove", cancel: "store.action.cancel", reinstall: "store.action.reinstall",
  download_figures: "store.action.download_figures", open: "store.action.open"
};

export const SECTION_LABEL: Record<OfferSection, TranslationKey> = {
  updates: "store.section.updates", installed: "store.section.installed", available: "store.section.available", later: "store.section.later"
};

export const CATEGORY_LABEL: Record<OfferCategory, TranslationKey> = {
  varsity: "store.category.varsity", medical: "store.category.medical", engineering: "store.category.engineering", books: "store.category.books"
};

export const KIND_LABEL: Record<OfferKind, TranslationKey> = {
  university_collection: "store.kind.university_collection", publisher_book: "store.kind.publisher_book"
};

export const PHASE_LABEL: Record<JobPhase, TranslationKey> = {
  waiting: "store.phase.waiting", manifest: "store.phase.manifest", downloading: "store.phase.downloading", verifying: "store.phase.verifying",
  importing: "store.phase.importing", finishing: "store.phase.finishing", removing: "store.phase.removing"
};

export const NOTE_LABEL: Record<OfferNote, TranslationKey> = { update_paused: "store.note.update_paused", update_failed: "store.note.update_failed" };

/** Codes the installer, job controller and housekeeping can report. Anything else shows the generic message. */
export const ERROR_CODES = [
  "network", "no_space", "hash_mismatch", "manifest_hash", "manifest_invalid", "pack_invalid", "import_failed", "count_mismatch", "app_too_old",
  "offer_unavailable", "offer_not_found", "downgrade", "unsupported", "not_ready", "busy", "interrupted", "cancelled", "catalogue_rejected", "not_installed"
] as const;

const ERROR_LABEL: Record<(typeof ERROR_CODES)[number], TranslationKey> = {
  network: "store.error.network", no_space: "store.error.no_space", hash_mismatch: "store.error.hash_mismatch", manifest_hash: "store.error.manifest_hash",
  manifest_invalid: "store.error.manifest_invalid", pack_invalid: "store.error.pack_invalid", import_failed: "store.error.import_failed",
  count_mismatch: "store.error.count_mismatch", app_too_old: "store.error.app_too_old", offer_unavailable: "store.error.offer_unavailable",
  offer_not_found: "store.error.offer_not_found", downgrade: "store.error.downgrade", unsupported: "store.error.unsupported", not_ready: "store.error.not_ready",
  busy: "store.error.busy", interrupted: "store.error.interrupted", cancelled: "store.error.cancelled", catalogue_rejected: "store.error.catalogue_rejected",
  not_installed: "store.error.not_installed"
};

export function errorLabel(code: string): TranslationKey {
  return (ERROR_LABEL as Record<string, TranslationKey>)[code] ?? "store.error.generic";
}

/** The explanatory sentence shown under an offer for states that need one (null when the state label says everything). */
export function noteKeyFor(view: Pick<OfferView, "state" | "note" | "inCatalogue">): TranslationKey | null {
  if (view.note) return NOTE_LABEL[view.note];
  switch (view.state) {
    case "paused": return "store.note.paused";
    case "assets_incomplete": return "store.note.assets";
    case "coming_soon": return "store.note.comingSoon";
    case "unavailable": return "store.note.unavailable";
    default: return !view.inCatalogue && view.state !== "working" && view.state !== "queued" ? "store.note.notInCatalogue" : null;
  }
}
