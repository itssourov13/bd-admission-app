import { createAssetResolver } from "./assetResolver";
import { deviceObjectStorage } from "./deviceStorage";

/** Resolves Store-installed figures (asset path -> app-private file URI). Consulted after the static Metro registry (content/assetSources.ts). */
export const storeAssetResolver = createAssetResolver({
  uriOf: (e) => (e.bytes === undefined ? null : deviceObjectStorage.uriOf({ sha256: e.sha256, ext: e.ext, bytes: e.bytes }))
});
