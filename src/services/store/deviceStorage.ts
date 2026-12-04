import { Directory, File, Paths } from "expo-file-system";
import { createObjectStorage, type FileEntry, type FileOps } from "./objectStorage";

/** Expo SDK 57 File/Directory binding for the app-private Store root (<documentDirectory>/store/...). Never a cache dir: the OS may not purge it. */
const segments = (rel: string): string[] => rel.split("/").filter(Boolean);
const fileAt = (rel: string): File => new File(Paths.document, ...segments(rel));
const dirAt = (rel: string): Directory => new Directory(Paths.document, ...segments(rel));

export const deviceFileOps: FileOps = {
  ensureDir(rel) { const d = dirAt(rel); if (!d.exists) d.create({ intermediates: true, idempotent: true }); },
  exists(rel) { try { const f = fileAt(rel); if (f.exists) return true; return dirAt(rel).exists; } catch { return false; } },
  size(rel) { try { const f = fileAt(rel); return f.exists ? f.size : null; } catch { return null; } },
  write(rel, bytes) { const f = fileAt(rel); if (!f.exists) f.create(); f.write(bytes); },
  move(from, to) { fileAt(from).moveSync(fileAt(to), { overwrite: true }); },
  read(rel) { return fileAt(rel).bytes(); },
  writeAt(rel, offset, bytes) {
    const f = fileAt(rel);
    if (!f.exists) f.create();
    const handle = f.open();
    try { handle.offset = offset; handle.writeBytes(bytes); } finally { handle.close(); }
  },
  readRange(rel, offset, length) {
    const handle = fileAt(rel).open();
    try { handle.offset = offset; return handle.readBytes(length); } finally { handle.close(); }
  },
  remove(rel) { const f = fileAt(rel); if (f.exists) f.delete(); },
  list(rel) {
    const d = dirAt(rel);
    if (!d.exists) return [];
    return d.list().map((e): FileEntry => ({ name: e.name, isDir: e instanceof Directory }));
  },
  uri(rel) { return fileAt(rel).uri; }
};

export const deviceObjectStorage = createObjectStorage(deviceFileOps);

/** Free bytes on the device's storage, or null when the platform does not report it. */
export function freeStorageBytes(): number | null {
  try { const n = Paths.availableDiskSpace; return Number.isFinite(n) && n >= 0 ? n : null; } catch { return null; }
}
