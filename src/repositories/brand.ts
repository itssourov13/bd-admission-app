// Persistence of the Store-delivered brand registry (ADR-075). SQL lives here; the pure sync service and the runtime call these functions.
import type { SqlDb } from "../db/types.ts";
import { validateBrandDocument, type BrandDocument } from "../services/store/brand.ts";
import type { ObjectExt } from "../services/store/types.ts";

export interface StoredBrandLogo { key: string; sha256: string; ext: ObjectExt; bytes: number }
export interface StoredBrandRegistry { version: number; sha256: string; document: BrandDocument; logos: StoredBrandLogo[] }

/** The registry the device holds, re-validated on read (a damaged row yields null, i.e. the bundled seed, never a crash). */
export async function getBrandRegistry(db: SqlDb): Promise<StoredBrandRegistry | null> {
  const row = await db.getFirstAsync<{ registry_version: number; sha256: string; document_json: string }>("SELECT registry_version, sha256, document_json FROM store_brand_registry WHERE id = 1");
  if (!row) return null;
  let parsed: unknown;
  try { parsed = JSON.parse(row.document_json); } catch { return null; }
  const v = validateBrandDocument(parsed, { registryVersion: row.registry_version });
  if (!v.ok || !v.value) return null;
  const logos = await db.getAllAsync<{ logo_key: string; sha256: string; ext: ObjectExt; bytes: number }>("SELECT logo_key, sha256, ext, bytes FROM store_brand_logos ORDER BY logo_key");
  return { version: row.registry_version, sha256: row.sha256, document: v.value, logos: logos.map((l) => ({ key: l.logo_key, sha256: l.sha256, ext: l.ext, bytes: l.bytes })) };
}

/**
 * Replaces the held registry and its logo rows in ONE transaction. Logo files are recorded in store_assets (INSERT OR IGNORE: shared
 * content-addressed files keep their original row). Logos of the superseded registry that nothing else references lose their store_assets row,
 * so the next orphan sweep reclaims the file.
 */
export async function replaceBrandRegistry(db: SqlDb, input: { version: number; sha256: string; json: string; logos: readonly StoredBrandLogo[] }, now: number): Promise<void> {
  await db.withTransactionAsync(async (tx) => {
    const before = await tx.getAllAsync<{ sha256: string }>("SELECT sha256 FROM store_brand_logos");
    await tx.runAsync(
      `INSERT INTO store_brand_registry (id, registry_version, sha256, document_json, updated_at) VALUES (1, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET registry_version = excluded.registry_version, sha256 = excluded.sha256, document_json = excluded.document_json, updated_at = excluded.updated_at`,
      [input.version, input.sha256, input.json, now]
    );
    await tx.runAsync("DELETE FROM store_brand_logos");
    for (const l of input.logos) {
      await tx.runAsync("INSERT OR IGNORE INTO store_assets (sha256, ext, bytes, stored_at) VALUES (?, ?, ?, ?)", [l.sha256, l.ext, l.bytes, now]);
      await tx.runAsync("INSERT INTO store_brand_logos (logo_key, sha256, ext, bytes) VALUES (?, ?, ?, ?)", [l.key, l.sha256, l.ext, l.bytes]);
    }
    const keep = new Set(input.logos.map((l) => l.sha256));
    for (const old of before) {
      if (keep.has(old.sha256)) continue;
      await tx.runAsync(
        "DELETE FROM store_assets WHERE sha256 = ? AND sha256 NOT IN (SELECT sha256 FROM store_install_assets) AND sha256 NOT IN (SELECT sha256 FROM store_brand_logos)",
        [old.sha256]
      );
    }
  });
}
