import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { freshDb, openMemoryDb } from "./helpers.ts";
import { LATEST_VERSION, MIGRATIONS, migrate } from "../src/db/schema.ts";
import { getProfile, saveDisplayName, setProfilePhotoPath, updateProfile } from "../src/repositories/userData.ts";
import {
  PROFILE_PHOTO_DIR,
  PROFILE_PHOTO_EDGE,
  PROFILE_PHOTO_MAX_BYTES,
  ProfilePhotoError,
  commitProfilePhoto,
  isProfilePhotoPath,
  newProfilePhotoPath,
  planPhotoTransform,
  reconcileProfilePhoto,
  removeProfilePhoto,
  resolveProfilePhotoUri,
  sweepProfilePhotoOrphans,
  type ProfilePhotoFiles
} from "../src/services/profilePhoto.ts";

/** In-memory stand-in for the expo-file-system binding: `sources` are temporary picker outputs, `stored` is the app-private profile/ directory. */
function fakeFiles(sources: Record<string, number> = {}) {
  const sourceFiles = new Map(Object.entries(sources));
  const stored = new Map<string, number>();
  const fail = { import: false, partialImport: false, remove: false, list: false };
  const files: ProfilePhotoFiles = {
    ensureDir() { /* directories are implicit */ },
    sourceSize: (uri) => sourceFiles.get(uri) ?? null,
    importFrom(uri, rel) {
      if (fail.import) throw new Error("disk full");
      const size = sourceFiles.get(uri);
      if (size === undefined) throw new Error("missing source");
      stored.set(rel, fail.partialImport ? Math.max(1, size - 1) : size);
      sourceFiles.delete(uri);
    },
    size: (rel) => stored.get(rel) ?? null,
    remove(rel) { if (fail.remove) throw new Error("locked"); stored.delete(rel); },
    list(rel) {
      if (fail.list) throw new Error("no dir");
      return [...stored.keys()].filter((k) => k.startsWith(`${rel}/`)).map((k) => k.slice(rel.length + 1));
    },
    uri: (rel) => `file:///data/document/${rel}`
  };
  return { files, stored, sourceFiles, fail };
}

const seq = (...values: number[]) => { let i = 0; return () => values[i++ % values.length]; };

test("migration v22 adds a nullable photo_path column and keeps every existing learner value", async () => {
  assert.equal(LATEST_VERSION >= 22, true);
  const v22 = MIGRATIONS.find((m) => m.version === 22);
  assert.equal(v22?.name, "profile_photo");

  const db = openMemoryDb();
  await migrate(db, MIGRATIONS.filter((m) => m.version < 22));
  await db.runAsync("INSERT INTO user_profile (id, display_name, language, flash_seconds, target_category, created_at, updated_at) VALUES (1, 'Existing learner', 'en', 45, 'medical', 1, 2)");

  assert.equal(await migrate(db), LATEST_VERSION);
  assert.equal(await migrate(db), LATEST_VERSION, "re-running is a no-op");
  const columns = await db.getAllAsync<{ name: string; notnull: number }>("PRAGMA table_info(user_profile)");
  const photo = columns.find((c) => c.name === "photo_path");
  assert.ok(photo);
  assert.equal(photo.notnull, 0);

  const profile = await getProfile(db);
  assert.deepEqual({ ...profile }, { displayName: "Existing learner", language: "en", targetCategory: "medical", flashSeconds: 45, photoPath: null });
});

test("setProfilePhotoPath stores, clears and reads back; a blocked write is reported", async () => {
  const db = await freshDb();
  assert.equal((await getProfile(db)).photoPath, null);
  const rel = newProfilePhotoPath(1_700_000_000_000, seq(0.1, 0.2, 0.3, 0.4, 0.5, 0.6));
  assert.equal(await setProfilePhotoPath(db, rel), rel);
  assert.equal((await getProfile(db)).photoPath, rel);
  assert.equal(await setProfilePhotoPath(db, null), null);

  db.raw.exec("CREATE TRIGGER block_photo BEFORE UPDATE OF photo_path ON user_profile BEGIN SELECT RAISE(IGNORE); END;");
  await assert.rejects(setProfilePhotoPath(db, rel), /not persisted/);
  assert.equal((await getProfile(db)).photoPath, null);
});

test("name and language updates never touch the photo reference, and the photo write never touches the name", async () => {
  const db = await freshDb();
  const rel = newProfilePhotoPath(1_700_000_000_000, seq(0.5));
  await setProfilePhotoPath(db, rel);
  await saveDisplayName(db, "Rahim");
  await updateProfile(db, { language: "en", flashSeconds: 40, targetCategory: "varsity" });
  assert.equal((await getProfile(db)).photoPath, rel);
  await setProfilePhotoPath(db, null);
  const p = await getProfile(db);
  assert.equal(p.displayName, "Rahim");
  assert.equal(p.language, "en");
});

test("photo paths are strictly validated and always relative to profile/", () => {
  const rel = newProfilePhotoPath(1_700_000_000_000, seq(0.99));
  assert.match(rel, /^profile\/photo-\d{13}-[0-9a-z]{6}\.jpg$/);
  assert.equal(isProfilePhotoPath(rel), true);
  for (const bad of [null, undefined, "", "photo.jpg", "../profile/photo-1700000000000-abcdef.jpg", "/data/profile/photo-1700000000000-abcdef.jpg", "file:///cache/x.jpg", "profile/../x.jpg", "profile/photo-1700000000000-abcdef.png", "profile/sub/photo-1700000000000-abcdef.jpg"]) {
    assert.equal(isProfilePhotoPath(bad as string | null | undefined), false, String(bad));
  }
});

test("transform plan centre-crops non-square pictures, never upscales and tolerates unknown sizes", () => {
  assert.deepEqual(planPhotoTransform(1000, 1000), { crop: null, resizeTo: PROFILE_PHOTO_EDGE });
  assert.deepEqual(planPhotoTransform(300, 300), { crop: null, resizeTo: null });
  assert.deepEqual(planPhotoTransform(1200, 800), { crop: { originX: 200, originY: 0, width: 800, height: 800 }, resizeTo: PROFILE_PHOTO_EDGE });
  assert.deepEqual(planPhotoTransform(400, 600), { crop: { originX: 0, originY: 100, width: 400, height: 400 }, resizeTo: null });
  assert.deepEqual(planPhotoTransform(undefined, 500), { crop: null, resizeTo: PROFILE_PHOTO_EDGE });
  assert.deepEqual(planPhotoTransform(0, 0), { crop: null, resizeTo: PROFILE_PHOTO_EDGE });
  assert.deepEqual(planPhotoTransform(Number.NaN, 10), { crop: null, resizeTo: PROFILE_PHOTO_EDGE });
});

test("first photo: the temporary file is moved into profile/ and only the relative path is stored", async () => {
  const db = await freshDb();
  const { files, stored, sourceFiles } = fakeFiles({ "file:///cache/ImageManipulator/a.jpg": 40_000 });
  const rel = await commitProfilePhoto(db, files, "file:///cache/ImageManipulator/a.jpg", { now: 1_700_000_000_001, random: seq(0.1) });
  assert.equal(isProfilePhotoPath(rel), true);
  assert.equal((await getProfile(db)).photoPath, rel);
  assert.equal(stored.get(rel), 40_000);
  assert.equal(sourceFiles.size, 0, "the cache copy is gone");
  assert.equal(resolveProfilePhotoUri(files, rel), `file:///data/document/${rel}`);
  assert.equal(rel.includes("cache"), false);
});

test("replacing a photo keeps exactly one file and deletes the old one only after the new reference is saved", async () => {
  const db = await freshDb();
  const { files, stored, sourceFiles } = fakeFiles({ "file:///c/1.jpg": 30_000, "file:///c/2.jpg": 50_000 });
  const first = await commitProfilePhoto(db, files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  const second = await commitProfilePhoto(db, files, "file:///c/2.jpg", { now: 1_700_000_000_002, random: seq(0.7) });
  assert.notEqual(first, second);
  assert.deepEqual([...stored.keys()], [second]);
  assert.equal((await getProfile(db)).photoPath, second);
  assert.equal(sourceFiles.size, 0);
});

test("a failed copy keeps the previous photo and reference and leaves no partial file", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000, "file:///c/2.jpg": 50_000, "file:///c/3.jpg": 50_000 });
  const first = await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });

  ctx.fail.import = true;
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/2.jpg", { now: 1_700_000_000_002, random: seq(0.4) }), (e) => e instanceof ProfilePhotoError && e.code === "storage");
  assert.equal((await getProfile(db)).photoPath, first);
  assert.deepEqual([...ctx.stored.keys()], [first]);

  ctx.fail.import = false;
  ctx.fail.partialImport = true;
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/3.jpg", { now: 1_700_000_000_003, random: seq(0.6) }), (e) => e instanceof ProfilePhotoError && e.code === "storage");
  assert.equal((await getProfile(db)).photoPath, first);
  assert.deepEqual([...ctx.stored.keys()], [first], "the truncated copy was removed");
});

test("a failed database write removes the new file and keeps the previous photo", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000, "file:///c/2.jpg": 50_000 });
  const first = await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });

  db.raw.exec("CREATE TRIGGER block_photo BEFORE UPDATE OF photo_path ON user_profile BEGIN SELECT RAISE(IGNORE); END;");
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/2.jpg", { now: 1_700_000_000_002, random: seq(0.4) }), (e) => e instanceof ProfilePhotoError && e.code === "persist");
  assert.equal((await getProfile(db)).photoPath, first);
  assert.deepEqual([...ctx.stored.keys()], [first]);
});

test("missing, empty and oversized picker output is rejected before anything is stored", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/empty.jpg": 0, "file:///c/huge.jpg": PROFILE_PHOTO_MAX_BYTES + 1 });
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/missing.jpg"), (e) => e instanceof ProfilePhotoError && e.code === "invalid");
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/empty.jpg"), (e) => e instanceof ProfilePhotoError && e.code === "invalid");
  await assert.rejects(commitProfilePhoto(db, ctx.files, "file:///c/huge.jpg"), (e) => e instanceof ProfilePhotoError && e.code === "too_large");
  assert.equal((await getProfile(db)).photoPath, null);
  assert.equal(ctx.stored.size, 0);
});

test("a failed old-file delete after a successful replace is harmless and is swept later", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000, "file:///c/2.jpg": 50_000 });
  const first = await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  ctx.fail.remove = true;
  const second = await commitProfilePhoto(db, ctx.files, "file:///c/2.jpg", { now: 1_700_000_000_002, random: seq(0.7) });
  assert.equal((await getProfile(db)).photoPath, second);
  assert.deepEqual([...ctx.stored.keys()].sort(), [first, second].sort());

  ctx.fail.remove = false;
  await reconcileProfilePhoto(db, ctx.files);
  assert.deepEqual([...ctx.stored.keys()], [second]);
});

test("removal clears the reference first and deletes the file; it is idempotent", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000 });
  await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  await removeProfilePhoto(db, ctx.files);
  assert.equal((await getProfile(db)).photoPath, null);
  assert.equal(ctx.stored.size, 0);
  await removeProfilePhoto(db, ctx.files);
  assert.equal((await getProfile(db)).photoPath, null);
});

test("removal with a failing file delete still clears the reference (no dangling pointer)", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000 });
  await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  ctx.fail.remove = true;
  await removeProfilePhoto(db, ctx.files);
  assert.equal((await getProfile(db)).photoPath, null);
  assert.equal(ctx.stored.size, 1, "orphan left for the next sweep");
  ctx.fail.remove = false;
  await reconcileProfilePhoto(db, ctx.files);
  assert.equal(ctx.stored.size, 0);
});

test("removal reports a database failure and keeps the photo", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000 });
  const rel = await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  db.raw.exec("CREATE TRIGGER block_photo BEFORE UPDATE OF photo_path ON user_profile BEGIN SELECT RAISE(IGNORE); END;");
  await assert.rejects(removeProfilePhoto(db, ctx.files), (e) => e instanceof ProfilePhotoError && e.code === "persist");
  assert.equal((await getProfile(db)).photoPath, rel);
  assert.equal(ctx.stored.has(rel), true);
});

test("reconcile clears a reference whose file is missing and sweeps orphans, but never touches foreign files", async () => {
  const db = await freshDb();
  const ctx = fakeFiles();
  const gone = newProfilePhotoPath(1_700_000_000_001, seq(0.3));
  await setProfilePhotoPath(db, gone);
  ctx.stored.set("profile/photo-1700000000009-zzzzzz.jpg", 10);
  ctx.stored.set("profile/notes.txt", 5);
  await reconcileProfilePhoto(db, ctx.files);
  assert.equal((await getProfile(db)).photoPath, null);
  assert.deepEqual([...ctx.stored.keys()], ["profile/notes.txt"]);
});

test("reconcile keeps a healthy photo, removes only the orphans and survives a failing directory listing", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000 });
  const rel = await commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.2) });
  ctx.stored.set("profile/photo-1700000000002-aaaaaa.jpg", 7);
  await reconcileProfilePhoto(db, ctx.files);
  assert.deepEqual([...ctx.stored.keys()], [rel]);

  ctx.fail.list = true;
  await reconcileProfilePhoto(db, ctx.files);
  assert.equal(sweepProfilePhotoOrphans(ctx.files, rel), 0);
  assert.equal((await getProfile(db)).photoPath, rel);
});

test("an empty or malformed stored photo never resolves to a URI", () => {
  const ctx = fakeFiles();
  const rel = newProfilePhotoPath(1_700_000_000_001, seq(0.2));
  assert.equal(resolveProfilePhotoUri(ctx.files, rel), null);
  ctx.stored.set(rel, 0);
  assert.equal(resolveProfilePhotoUri(ctx.files, rel), null);
  ctx.stored.set(rel, 12);
  assert.ok(resolveProfilePhotoUri(ctx.files, rel));
  assert.equal(resolveProfilePhotoUri(ctx.files, "../escape.jpg"), null);
  assert.equal(resolveProfilePhotoUri(ctx.files, null), null);
});

test("concurrent replace and remove are serialised: no interleaving, no deleted live file", async () => {
  const db = await freshDb();
  const ctx = fakeFiles({ "file:///c/1.jpg": 30_000, "file:///c/2.jpg": 50_000, "file:///c/3.jpg": 60_000 });
  const results = await Promise.allSettled([
    commitProfilePhoto(db, ctx.files, "file:///c/1.jpg", { now: 1_700_000_000_001, random: seq(0.1) }),
    commitProfilePhoto(db, ctx.files, "file:///c/2.jpg", { now: 1_700_000_000_002, random: seq(0.5) }),
    removeProfilePhoto(db, ctx.files),
    commitProfilePhoto(db, ctx.files, "file:///c/3.jpg", { now: 1_700_000_000_003, random: seq(0.9) })
  ]);
  assert.equal(results.every((r) => r.status === "fulfilled"), true);
  const { photoPath } = await getProfile(db);
  assert.ok(photoPath);
  assert.deepEqual([...ctx.stored.keys()], [photoPath]);
  assert.equal(ctx.stored.get(photoPath), 60_000);
});

test("the photo reference stays inside the profile screen stack: no export, report or network module reads it", () => {
  const offenders: string[] = [];
  const allowed = new Set([
    join("src", "services", "profilePhoto.ts"),
    join("src", "services", "profilePhotoDevice.ts"),
    join("src", "services", "profilePhotoPicker.ts"),
    join("src", "repositories", "userData.ts"),
    join("src", "types", "domain.ts"),
    join("src", "db", "schema.ts"),
    join("src", "features", "profile", "useProfilePhoto.ts"),
    join("src", "features", "profile", "ProfileAvatar.tsx")
  ]);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) { walk(full); continue; }
      if (!/\.(ts|tsx)$/.test(name) || allowed.has(full)) continue;
      if (/photo_path|photoPath|profilePhoto|PROFILE_PHOTO/.test(readFileSync(full, "utf8")) && !full.startsWith(join("src", "features", "profile"))) offenders.push(full);
    }
  };
  walk("src");
  assert.deepEqual(offenders, [], "only the Profile feature may reference the photo");
  for (const name of ["issueReports.ts"]) {
    const source = readFileSync(join("src", "repositories", name), "utf8");
    assert.equal(/user_profile|photo/i.test(source), false, `${name} must not read the profile`);
  }
  assert.equal(readdirSync(join("src", "services", "telegramReports")).some((f) => /photo/i.test(readFileSync(join("src", "services", "telegramReports", f), "utf8"))), false);
  assert.equal(PROFILE_PHOTO_DIR, "profile");
});

test("Android config: gallery-only picker, no runtime permissions, camera and microphone blocked", () => {
  const require = createRequire(import.meta.url);
  const config = require("../app.config.js") as { android: { permissions: string[]; blockedPermissions: string[] }; plugins: unknown[] };
  assert.deepEqual(config.android.permissions, []);
  for (const permission of ["android.permission.CAMERA", "android.permission.RECORD_AUDIO", "android.permission.SYSTEM_ALERT_WINDOW"]) {
    assert.ok(config.android.blockedPermissions.includes(permission), permission);
  }
  const picker = config.plugins.find((p) => Array.isArray(p) && p[0] === "expo-image-picker") as [string, Record<string, unknown>] | undefined;
  assert.deepEqual(picker?.[1], { cameraPermission: false, microphonePermission: false });
});
