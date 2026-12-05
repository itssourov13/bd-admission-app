import { useSyncExternalStore } from "react";
import type { BrandResolver } from "../../services/store/brand";
import { getBrand, getBrandRevision, resolveLogoAsset, subscribeBrand } from "./brandState";
import type { LogoAsset } from "./logoAsset";

/** Re-renders the caller when the active registry (or a logo file's health) changes. Returns the current resolver. */
export function useBrand(): BrandResolver {
  useSyncExternalStore(subscribeBrand, getBrandRevision, getBrandRevision);
  return getBrand();
}

/** Artwork for a university code/id/key; undefined => draw a monogram. */
export function useInstitutionLogo(code: string): LogoAsset | undefined {
  const brand = useBrand();
  return resolveLogoAsset(brand.institution(code), brand);
}

/** Artwork for a publisher key/alias/slug/logo key; undefined => draw a monogram. */
export function usePublisherLogo(...tokens: (string | null | undefined)[]): LogoAsset | undefined {
  const brand = useBrand();
  for (const t of tokens) { const p = brand.publisher(t); if (p) return resolveLogoAsset(p, brand); }
  return undefined;
}
