import type { SendItem } from "../../../src/services/telegramReports/contract.ts";

/**
 * Persistence port of the relay. `PgStore` (Neon Postgres) is the production implementation; `MemoryStore` has identical
 * semantics for local runs and tests (a shared conformance suite in tests/telegram-relay.test.ts runs against both).
 * No report content is ever stored here: only ids, revision numbers, status and Telegram message ids.
 */

export type ClaimState = "claimed" | "sent" | "in_progress" | "uncertain";

export interface Claim {
  reportId: string;
  revision: number;
  state: ClaimState;
  /** Telegram message id when the revision was already delivered. */
  messageId: number | null;
  /** For `uncertain`: why delivery cannot be ruled out. */
  code: string | null;
}

export type FinishOutcome =
  | { kind: "sent"; messageId: number }
  | { kind: "failed"; code: string }
  | { kind: "uncertain"; code: string };

export interface ItemKey { reportId: string; revision: number }
export interface ClaimItem extends SendItem { questionId: string }

export interface RateLimits { perInstallPerHour: number; globalPerHour: number }
export interface RateDecision { allowed: boolean; retryAfterSeconds: number }

export interface DeliveryStore {
  /** Counts this request against the per-installation and global hourly limits and records it when admitted. */
  admit(installId: string, limits: RateLimits, itemCount: number, requestId: string, now: Date): Promise<RateDecision>;
  /**
   * Atomically takes ownership of each report revision. `claimed` = this request must post it. A revision that is already
   * `sent` is never claimed again; `in_progress` is held by a live request; `uncertain` is only re-claimed with `allowResend`.
   * A claim whose lease expired is first downgraded to `uncertain` (its request may have posted before it died).
   */
  claim(installId: string, items: readonly ClaimItem[], requestId: string, allowResend: boolean, leaseSeconds: number, now: Date): Promise<Claim[]>;
  finish(installId: string, keys: readonly ItemKey[], outcome: FinishOutcome, now: Date): Promise<void>;
}

interface MemItem {
  status: "sending" | "sent" | "failed" | "uncertain";
  attempts: number;
  messageId: number | null;
  code: string | null;
  leaseUntil: number | null;
}

const RELAY_UNCERTAIN = new Set(["telegram_ambiguous", "lease_expired"]);

export class MemoryStore implements DeliveryStore {
  private items = new Map<string, MemItem>();
  private requests: { installId: string; at: number }[] = [];
  private key = (installId: string, k: ItemKey) => `${installId}|${k.reportId}|${k.revision}`;

  /** Test helper. */
  statusOf(installId: string, k: ItemKey): MemItem | undefined { return this.items.get(this.key(installId, k)); }

  async admit(installId: string, limits: RateLimits, _itemCount: number, _requestId: string, now: Date): Promise<RateDecision> {
    const since = now.getTime() - 3_600_000;
    this.requests = this.requests.filter((r) => r.at > now.getTime() - 2 * 86_400_000);
    const recent = this.requests.filter((r) => r.at > since);
    const mine = recent.filter((r) => r.installId === installId);
    const blocked = mine.length >= limits.perInstallPerHour ? mine : recent.length >= limits.globalPerHour ? recent : null;
    if (blocked) {
      const oldest = Math.min(...blocked.map((r) => r.at));
      return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((oldest + 3_600_000 - now.getTime()) / 1000)) };
    }
    this.requests.push({ installId, at: now.getTime() });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  async claim(installId: string, items: readonly ClaimItem[], _requestId: string, allowResend: boolean, leaseSeconds: number, now: Date): Promise<Claim[]> {
    for (const [k, v] of this.items) {
      if (k.startsWith(`${installId}|`) && v.status === "sending" && v.leaseUntil !== null && v.leaseUntil < now.getTime()) { v.status = "uncertain"; v.code = "lease_expired"; v.leaseUntil = null; }
    }
    return items.map((it): Claim => {
      const k = this.key(installId, it);
      const cur = this.items.get(k);
      const claimNow = () => {
        this.items.set(k, { status: "sending", attempts: (cur?.attempts ?? 0) + 1, messageId: null, code: null, leaseUntil: now.getTime() + leaseSeconds * 1000 });
        return { reportId: it.reportId, revision: it.revision, state: "claimed" as const, messageId: null, code: null };
      };
      if (!cur || cur.status === "failed" || (cur.status === "uncertain" && allowResend)) return claimNow();
      const base = { reportId: it.reportId, revision: it.revision, messageId: cur.messageId, code: null as string | null };
      if (cur.status === "sent") return { ...base, state: "sent" };
      if (cur.status === "sending") return { ...base, state: "in_progress" };
      return { ...base, state: "uncertain", code: cur.code && RELAY_UNCERTAIN.has(cur.code) ? cur.code : "earlier_uncertain" };
    });
  }

  async finish(installId: string, keys: readonly ItemKey[], outcome: FinishOutcome, _now: Date): Promise<void> {
    for (const k of keys) {
      const cur = this.items.get(this.key(installId, k));
      if (!cur) continue;
      // A confirmed Telegram message id is definitive even if the lease lapsed meanwhile (sending|uncertain -> sent).
      if (outcome.kind !== "sent" && cur.status !== "sending") continue;
      if (outcome.kind === "sent" && cur.status !== "sending" && cur.status !== "uncertain") continue;
      cur.leaseUntil = null;
      if (outcome.kind === "sent") { cur.status = "sent"; cur.messageId = outcome.messageId; cur.code = null; }
      else { cur.status = outcome.kind; cur.code = outcome.code; }
    }
  }
}
