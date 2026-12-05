import type { BrandResolver } from "../../services/store/brand.ts";
import { getBrand } from "../branding/brandState.ts";

/**
 * Parent-university identity. The content model stores one `institutions` row per source bank, so a single university
 * can appear as several rows (RU / RU-V, JU / JU-U, HSTU / HSTU-U). Suffixes such as -U (unverified bank) and -V
 * (verified bank) are internal content-quality labels, not universities, and must never reach the UI as separate
 * entries. Grouping is derived at read time; no database change is involved. Pure module (no React Native imports).
 */

export interface UniversityMeta {
  key: string;
  shortName: string;
  name: { en: string; bn: string };
}

/**
 * Identity (names, short names, order, variant grouping) comes from the brand registry (ADR-075), never from this file: the Store-delivered
 * registry when the device holds one, otherwise the bundled offline seed. Every function takes an optional resolver for tests; production code
 * uses the active registry. Adding a university is a content-repository change, not an edit here.
 */
export const universityMetas = (brand: BrandResolver = getBrand()): UniversityMeta[] =>
  brand.institutions.map((i) => ({ key: i.key, shortName: i.shortName, name: i.name }));

/** Parent key for an institution code: "RU-V" -> "ru", "JU-U" -> "ju", "DU" -> "du"; an unregistered "ZZ-U" -> "zz". */
export function universityKeyOf(code: string, brand: BrandResolver = getBrand()): string {
  return brand.institutionKeyOf(code);
}

export function universityShortName(code: string, brand: BrandResolver = getBrand()): string {
  const key = brand.institutionKeyOf(code);
  return brand.institution(key)?.shortName ?? key.toUpperCase();
}

/** Removes internal content-quality decorations from a stored institution name. */
export function cleanInstitutionName(name: string): string {
  return name
    .replace(/^\s*UNVERIFIED\s*[—–-]\s*/i, "")
    .replace(/\s*[—–-]\s*Verified Question Bank\s*$/i, "")
    .replace(/^\s*Rajshahi University\s*$/i, "University of Rajshahi")
    .trim();
}

export function universityDisplayName(code: string, storedName: string, lang: "en" | "bn", brand: BrandResolver = getBrand()): string {
  const known = brand.institution(code);
  return known ? known.name[lang] : cleanInstitutionName(storedName);
}

export interface InstitutionLike {
  id: string;
  code: string;
  name: string;
  paperCount: number;
  questionCount: number;
  eligibleCount: number;
  reviewCandidateCount: number;
}

export interface UniversityGroup {
  key: string;
  shortName: string;
  /** Stored institution ids belonging to this university (all variants). */
  institutionIds: string[];
  paperCount: number;
  questionCount: number;
  eligibleCount: number;
  reviewCandidateCount: number;
  /** Cleaned fallback name for universities that are not in the brand registry. */
  fallbackName: string;
}

export function groupInstitutions(items: readonly InstitutionLike[], brand: BrandResolver = getBrand()): UniversityGroup[] {
  const groups = new Map<string, UniversityGroup>();
  for (const item of items) {
    const key = brand.institutionKeyOf(item.code);
    let g = groups.get(key);
    if (!g) {
      g = {
        key, shortName: universityShortName(item.code, brand), institutionIds: [], paperCount: 0, questionCount: 0,
        eligibleCount: 0, reviewCandidateCount: 0, fallbackName: cleanInstitutionName(item.name)
      };
      groups.set(key, g);
    }
    g.institutionIds.push(item.id);
    g.paperCount += item.paperCount;
    // A question may appear under several variants; summing is an upper bound and is only used as a display total.
    g.questionCount += item.questionCount;
    g.eligibleCount += item.eligibleCount;
    g.reviewCandidateCount += item.reviewCandidateCount;
  }
  return [...groups.values()].sort((a, b) => brand.orderOf(a.key) - brand.orderOf(b.key) || a.key.localeCompare(b.key));
}
