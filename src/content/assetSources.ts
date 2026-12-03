import { useSyncExternalStore } from "react";
import type { ImageSourcePropType } from "react-native";
import { getQuestionAssetSource } from "./questionAssets";
import { storeAssetResolver } from "../services/store/dynamicAssets";

/**
 * Figure resolution for the UI. Order: (1) the static Metro registry (ASPECT overlay figures bundled in the APK), then (2) figures the
 * Store installed into app-private storage (file URI). A path found in neither is returned with `source: null` so the caller shows a
 * visible placeholder instead of silently dropping a diagram the question depends on.
 */
export interface ResolvedAsset { path: string; source: ImageSourcePropType | null; /** True for a Store-installed file (its size is unknown until loaded). */ dynamic: boolean }

export function resolveAsset(path: string): ResolvedAsset {
  const bundled = getQuestionAssetSource(path);
  if (bundled) return { path, source: bundled, dynamic: false };
  const installed = storeAssetResolver.resolve(path);
  return installed ? { path, source: installed, dynamic: true } : { path, source: null, dynamic: false };
}

export function resolveQuestionAssets(paths: readonly string[]): ResolvedAsset[] {
  return paths.map(resolveAsset);
}

/** Re-renders a component when Store figures are installed, removed, repaired or found unreadable. */
export function useAssetRevision(): number {
  return useSyncExternalStore(storeAssetResolver.subscribe, storeAssetResolver.getRevision, storeAssetResolver.getRevision);
}

/** An <Image> could not load this Store figure's file: show the placeholder instead of a blank frame. */
export function reportBrokenAsset(path: string): void {
  storeAssetResolver.markBroken(path);
}
