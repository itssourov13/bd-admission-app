import { Directory, File, Paths } from "expo-file-system";
import type { ProfilePhotoFiles } from "./profilePhoto";

/**
 * Expo SDK 57 File/Directory binding for the profile photo. Everything lives under `<documentDirectory>/profile/`:
 * app-private, not purgeable by the OS like the cache directory, and not visible to other apps or the gallery.
 */
const segments = (rel: string): string[] => rel.split("/").filter(Boolean);
const fileAt = (rel: string): File => new File(Paths.document, ...segments(rel));
const dirAt = (rel: string): Directory => new Directory(Paths.document, ...segments(rel));

export const deviceProfilePhotoFiles: ProfilePhotoFiles = {
  ensureDir(rel) { const d = dirAt(rel); if (!d.exists) d.create({ intermediates: true, idempotent: true }); },
  sourceSize(sourceUri) {
    try { const f = new File(sourceUri); return f.exists ? f.size : null; } catch { return null; }
  },
  importFrom(sourceUri, rel) {
    // Same-volume move: no second copy of the bytes, and the temporary cache file disappears with it.
    new File(sourceUri).moveSync(fileAt(rel), { overwrite: false });
  },
  size(rel) { try { const f = fileAt(rel); return f.exists ? f.size : null; } catch { return null; } },
  remove(rel) { const f = fileAt(rel); if (f.exists) f.delete(); },
  list(rel) {
    const d = dirAt(rel);
    return d.exists ? d.list().map((e) => e.name) : [];
  },
  uri(rel) { return fileAt(rel).uri; }
};
