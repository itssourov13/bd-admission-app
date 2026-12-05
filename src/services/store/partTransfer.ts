// Ranged, file-backed transfer of ONE large Store object (docs/store/PACKAGE_DELIVERY.md). Pure over injected I/O: Node tests and the device share it.
// The object is fetched in bounded HTTP Range slices and appended to its `.part` file; memory use is one slice, whatever the object size.
// Resume is structural, not stateful: the next attempt starts at the part file's real length, so a crash/kill/network drop loses at most one
// slice and no resume record can go stale. Integrity is never decided here: the installer proves size + streaming SHA-256 afterwards.
import type { ObjectRef } from "./types.ts";
import { HttpError } from "./httpClient.ts";

export const RANGE_SLICE_BYTES = 4 * 1024 * 1024;

export interface RangeResponse { status: number; bytes: Uint8Array }
export interface PartTransferDeps {
  /** GET `path` with `Range: bytes=start-endInclusive`; resolves a 206 (or a 200 carrying the whole object) with its body. Retries live here. */
  fetchRange: (path: string, start: number, endInclusive: number, signal?: AbortSignal) => Promise<RangeResponse>;
  partBytes: (ref: ObjectRef) => number;
  appendPart: (ref: ObjectRef, offset: number, bytes: Uint8Array) => void;
  discardPart: (ref: ObjectRef) => Promise<void> | void;
  objectPath: (ref: ObjectRef) => string;
  sliceBytes?: number;
}

export function createRangedPartTransfer(deps: PartTransferDeps): (ref: ObjectRef, ctx: { offset: number; signal?: AbortSignal; onBytes?: (bytesInPart: number) => void }) => Promise<void> {
  const slice = deps.sliceBytes ?? RANGE_SLICE_BYTES;
  return async (ref, ctx) => {
    let offset = deps.partBytes(ref);
    if (offset !== ctx.offset) offset = Math.min(offset, ctx.offset);
    if (offset > ref.bytes) { await deps.discardPart(ref); offset = 0; }
    const path = deps.objectPath(ref);
    while (offset < ref.bytes) {
      if (ctx.signal?.aborted) throw new Error("Cancelled.");
      const end = Math.min(ref.bytes, offset + slice) - 1;
      const res = await deps.fetchRange(path, offset, end, ctx.signal);
      const want = end - offset + 1;
      if (res.status === 200 && res.bytes.length === ref.bytes && offset === 0) {
        // The server ignored Range and sent the whole object: acceptable only when it is small enough to have been one slice.
        if (ref.bytes > slice) throw new HttpError(416, "The server does not support range requests for large files.");
        deps.appendPart(ref, 0, res.bytes); offset = ref.bytes; ctx.onBytes?.(offset); break;
      }
      if (res.status !== 206 || res.bytes.length !== want) throw new HttpError(res.status, `Unexpected range response (${res.status}, ${res.bytes.length} of ${want} bytes).`);
      deps.appendPart(ref, offset, res.bytes);
      offset += res.bytes.length;
      ctx.onBytes?.(offset);
    }
  };
}
