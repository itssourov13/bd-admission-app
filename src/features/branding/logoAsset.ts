/** A hash-verified brand asset delivered by the signed Store registry and stored in app-private storage. */
export type LogoAsset = {
  kind: "file";
  uri: string;
  ext: "png" | "webp" | "jpg" | "svg";
  sha256: string;
};
