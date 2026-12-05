/**
 * Bounded automatic retry for the exam deadline finalisation (AUD-08). Pure and React-free.
 * The first attempt is immediate; after a failed finalisation the next automatic attempt is delayed and the total is capped, so a persistent
 * SQLite failure can never spin. After the cap the student still has the manual Submit button and the startup overdue-exam finalisation.
 */
export const TIMEOUT_MAX_ATTEMPTS = 3;
export const TIMEOUT_RETRY_DELAY_MS = 1500;

export interface TimeoutRetry {
  /** Claims the next automatic attempt. `null` means the budget is spent. */
  next(): { delayMs: number } | null;
  readonly attempts: number;
}

export function createTimeoutRetry(maxAttempts: number = TIMEOUT_MAX_ATTEMPTS, retryDelayMs: number = TIMEOUT_RETRY_DELAY_MS): TimeoutRetry {
  let attempts = 0;
  return {
    next() {
      if (attempts >= maxAttempts) return null;
      const delayMs = attempts === 0 ? 0 : attempts * retryDelayMs;
      attempts++;
      return { delayMs };
    },
    get attempts() { return attempts; }
  };
}
