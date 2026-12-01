import type { PackageErrorCode } from "../../services/packageManager.ts";
import type { TranslationKey } from "../../i18n/translations.ts";

/** Presentation helpers for the package screens (no React, unit-tested). */
export function megabytes(bytes: number): string {
  const mb = bytes / 1_048_576;
  return mb >= 100 ? String(Math.round(mb)) : mb.toFixed(1);
}

export const PACKAGE_ERROR_KEYS: Record<PackageErrorCode, TranslationKey> = {
  not_archive: "pkg.err.not_archive", unsupported: "pkg.err.unsupported", checksum: "pkg.err.checksum", archive_checksum: "pkg.err.archive_checksum",
  downgrade: "pkg.err.downgrade", app_too_old: "pkg.err.app_too_old", invalid: "pkg.err.invalid", storage: "pkg.err.storage", network: "pkg.err.network",
  missing_package: "pkg.err.missing_package", not_removable: "pkg.err.not_removable", cancelled: "pkg.err.cancelled", unknown: "pkg.err.unknown"
};

export const PACKAGE_HISTORY_KEYS: Record<string, TranslationKey> = {
  install: "pkg.history.install", update: "pkg.history.update", reinstall: "pkg.history.reinstall", remove: "pkg.history.remove",
  delete_package: "pkg.history.delete_package", refused: "pkg.history.refused"
};

/** Fraction 0..1 of an install/download for the progress bar. */
export function progressFraction(done: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.max(0, Math.min(1, done / total));
}
