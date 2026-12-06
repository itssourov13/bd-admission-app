import type { SqlDb } from "../db/types.ts";
import { getProfile, setProfilePhotoPath } from "../repositories/userData.ts";

/**
 * Local profile photo: durable, app-private, offline, a single file at a time.
 *
 * This module is free of React Native imports so every rule below runs under the Node test runner. The device binding
 * (expo-file-system) lives in profilePhotoDevice.ts and the picker/cropper in profilePhotoPicker.ts.
 *
 * Durability model
 *  - The picker/manipulator hands back a TEMPORARY cache file. It is never referenced; it is moved into
 *    `<documentDirectory>/profile/` under a unique name, and only the RELATIVE path is stored in `user_profile.photo_path`.
 *  - A unique name per photo (never overwriting) keeps the previous photo intact until the new one is committed, and
 *    makes the image component's URI cache impossible to serve stale pixels.
 *  - Replace order: validate -> copy into durable storage -> verify -> persist reference (read back) -> only then delete the old file.
 *    Any failure before the reference is persisted deletes the new file and leaves the previous photo and reference untouched.
 *  - Orphans (a crash between copy and persist, or a failed old-file delete) are swept to "everything in profile/ except the current photo".
 *  - The photo is never part of question-report exports, Telegram delivery or any network code path: nothing outside this module and the
 *    Profile screen reads `photo_path`.
 */

export const PROFILE_PHOTO_DIR = "profile";
/** Square edge of the stored image. 512 px is >7x the 68-72 dp avatar at xxxhdpi, so it stays sharp while costing ~30-90 KB. */
export const PROFILE_PHOTO_EDGE = 512;
/** JPEG quality used when the image is re-encoded. */
export const PROFILE_PHOTO_QUALITY = 0.82;
/** Hard ceiling for the processed file. A 512 px JPEG is far below this; anything above signals a processing failure. */
export const PROFILE_PHOTO_MAX_BYTES = 1_500_000;

const NAME_PATTERN = /^photo-\d{10,}-[0-9a-z]{6}\.jpg$/;
const PATH_PATTERN = /^profile\/photo-\d{10,}-[0-9a-z]{6}\.jpg$/;

export type ProfilePhotoErrorCode =
  /** The picker itself failed to open or returned an error. */
  | "picker"
  /** The selected file is not a usable image (missing, empty, undecodable). */
  | "invalid"
  /** The processed image is unexpectedly large. */
  | "too_large"
  /** Copying into app-private storage failed or produced an incomplete file. */
  | "storage"
  /** The new reference could not be written to the database. */
  | "persist";

export class ProfilePhotoError extends Error {
  readonly code: ProfilePhotoErrorCode;
  constructor(code: ProfilePhotoErrorCode, message?: string) {
    super(message ?? `Profile photo error: ${code}`);
    this.name = "ProfilePhotoError";
    this.code = code;
  }
}

/** File operations the service needs. `rel` is always relative to the app-private document directory. */
export interface ProfilePhotoFiles {
  ensureDir(rel: string): void;
  /** Size in bytes of an arbitrary source URI (the processed temporary file), or null when it does not exist. */
  sourceSize(sourceUri: string): number | null;
  /** Moves the temporary source file into app-private storage at `rel`. Must not leave a partial destination on failure. */
  importFrom(sourceUri: string, rel: string): void;
  /** Size in bytes of the stored file at `rel`, or null when it does not exist. */
  size(rel: string): number | null;
  remove(rel: string): void;
  /** Names (not paths) of the entries directly inside the directory `rel`; empty when the directory does not exist. */
  list(rel: string): string[];
  uri(rel: string): string;
}

/** Accepts only paths this module creates, so a tampered or legacy value can never point outside `profile/`. */
export function isProfilePhotoPath(path: string | null | undefined): path is string {
  return typeof path === "string" && PATH_PATTERN.test(path);
}

/** `profile/photo-<ms since epoch>-<6 base36 chars>.jpg` */
export function newProfilePhotoPath(now: number, random: () => number = Math.random): string {
  let suffix = "";
  while (suffix.length < 6) suffix += Math.floor(random() * 36).toString(36);
  return `${PROFILE_PHOTO_DIR}/photo-${String(Math.trunc(now)).padStart(10, "0")}-${suffix}.jpg`;
}

export interface PhotoTransformPlan {
  /** Centre square crop, only when the picked image is not already square. */
  crop: { originX: number; originY: number; width: number; height: number } | null;
  /** Target square edge in px, only when the (cropped) image is larger than the stored size. Never upscales. */
  resizeTo: number | null;
}

/**
 * Pure planning of the post-picker transform. The platform cropper normally returns a square, so this is a safety net for
 * pickers/devices that ignore the aspect hint, and the single place that decides the stored resolution.
 * Unknown or invalid dimensions skip the crop (the manipulator still re-encodes at the target size from the width).
 */
export function planPhotoTransform(width: number | undefined, height: number | undefined): PhotoTransformPlan {
  const w = Number.isFinite(width) && (width as number) > 0 ? Math.floor(width as number) : 0;
  const h = Number.isFinite(height) && (height as number) > 0 ? Math.floor(height as number) : 0;
  if (!w || !h) return { crop: null, resizeTo: PROFILE_PHOTO_EDGE };
  const side = Math.min(w, h);
  const crop = w === h ? null : { originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side };
  return { crop, resizeTo: side > PROFILE_PHOTO_EDGE ? PROFILE_PHOTO_EDGE : null };
}

// One photo operation at a time per process. Two quick taps, or a replace racing a remove, can never interleave their
// copy -> persist -> cleanup steps and delete each other's file.
let tail: Promise<unknown> = Promise.resolve();
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = tail.then(task, task);
  tail = run.catch(() => undefined);
  return run;
}

function tryRemove(files: ProfilePhotoFiles, rel: string): void {
  try { files.remove(rel); } catch { /* a leftover file is harmless; the next sweep retries it */ }
}

/** Deletes every file this module could have written to `profile/` except the one in use. Foreign names are never touched. */
export function sweepProfilePhotoOrphans(files: ProfilePhotoFiles, keepPath: string | null): number {
  let removed = 0;
  let names: string[];
  try { names = files.list(PROFILE_PHOTO_DIR); } catch { return 0; }
  const keep = keepPath && isProfilePhotoPath(keepPath) ? keepPath.slice(PROFILE_PHOTO_DIR.length + 1) : null;
  for (const name of names) {
    if (name === keep || !NAME_PATTERN.test(name)) continue;
    tryRemove(files, `${PROFILE_PHOTO_DIR}/${name}`);
    removed++;
  }
  return removed;
}

/**
 * Synchronous, side-effect-free resolution for rendering: the displayable URI of a stored path, or null when there is no photo,
 * the reference is malformed, or the file is missing/empty. Callers fall back to the avatar placeholder on null.
 */
export function resolveProfilePhotoUri(files: ProfilePhotoFiles, photoPath: string | null | undefined): string | null {
  if (!isProfilePhotoPath(photoPath)) return null;
  try {
    const size = files.size(photoPath);
    return size !== null && size > 0 ? files.uri(photoPath) : null;
  } catch { return null; }
}

/**
 * Heals the stored state once per Profile load: a reference to a missing/invalid file is cleared (so a retry/remove starts clean),
 * and orphaned files are swept. Never throws; a failure just leaves things as they were.
 */
export function reconcileProfilePhoto(db: SqlDb, files: ProfilePhotoFiles): Promise<void> {
  return serialize(async () => {
    try {
      const { photoPath } = await getProfile(db);
      if (photoPath !== null && resolveProfilePhotoUri(files, photoPath) === null) {
        await setProfilePhotoPath(db, null);
        sweepProfilePhotoOrphans(files, null);
        return;
      }
      sweepProfilePhotoOrphans(files, photoPath);
    } catch { /* best effort */ }
  });
}

export interface CommitOptions { now?: number; random?: () => number }

/**
 * Commits a processed image (temporary file) as the profile photo. Resolves with the new relative path.
 * Throws ProfilePhotoError; on any throw the previous photo file and reference are exactly as before.
 */
export function commitProfilePhoto(db: SqlDb, files: ProfilePhotoFiles, sourceUri: string, options: CommitOptions = {}): Promise<string> {
  return serialize(async () => {
    const sourceBytes = files.sourceSize(sourceUri);
    if (sourceBytes === null || sourceBytes <= 0) throw new ProfilePhotoError("invalid");
    if (sourceBytes > PROFILE_PHOTO_MAX_BYTES) throw new ProfilePhotoError("too_large");

    let previous: string | null;
    try { previous = (await getProfile(db)).photoPath; } catch { throw new ProfilePhotoError("persist"); }

    const rel = newProfilePhotoPath(options.now ?? Date.now(), options.random);
    try {
      files.ensureDir(PROFILE_PHOTO_DIR);
      files.importFrom(sourceUri, rel);
      if (files.size(rel) !== sourceBytes) throw new Error("incomplete copy");
    } catch {
      tryRemove(files, rel);
      throw new ProfilePhotoError("storage");
    }

    try {
      await setProfilePhotoPath(db, rel);
    } catch {
      tryRemove(files, rel);
      throw new ProfilePhotoError("persist");
    }

    // The new photo is durable and referenced; only now is the old one expendable.
    if (previous && previous !== rel && isProfilePhotoPath(previous)) tryRemove(files, previous);
    sweepProfilePhotoOrphans(files, rel);
    return rel;
  });
}

/** Removes the profile photo. The reference is cleared first (and verified); the file is deleted afterwards, so a failure never leaves a dangling reference. */
export function removeProfilePhoto(db: SqlDb, files: ProfilePhotoFiles): Promise<void> {
  return serialize(async () => {
    let previous: string | null;
    try {
      previous = (await getProfile(db)).photoPath;
      if (previous !== null) await setProfilePhotoPath(db, null);
    } catch { throw new ProfilePhotoError("persist"); }
    if (previous && isProfilePhotoPath(previous)) tryRemove(files, previous);
    sweepProfilePhotoOrphans(files, null);
  });
}
