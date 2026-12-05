-- Telegram report relay (docs/backend/TELEGRAM_REPORT_DELIVERY.md). Run once per Neon branch/database: `npm run migrate`.
-- Idempotent. Stores delivery bookkeeping only: ids, revision numbers, status and Telegram message ids. It never stores question
-- text, options, reporter notes or any personal data; the report itself exists only in the user's phone and the Telegram post.

CREATE TABLE IF NOT EXISTS schema_migrations (
  name text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

-- One row per (installation, report, revision): the idempotency unit. A revision that reached 'sent' is never posted again.
--   sending    a live request owns it (lease_until); an expired lease is downgraded to 'uncertain' on the next claim
--   sent       Telegram accepted the document (telegram_message_id)
--   failed     Telegram/relay refused it; nothing was posted; may be claimed again
--   uncertain  the post may or may not have happened; only re-claimed when the person explicitly confirms
CREATE TABLE IF NOT EXISTS telegram_report_items (
  install_id uuid NOT NULL,
  report_id text NOT NULL,
  revision bigint NOT NULL,
  question_id text NOT NULL,
  status text NOT NULL CHECK (status IN ('sending', 'sent', 'failed', 'uncertain')),
  attempts integer NOT NULL DEFAULT 1,
  request_id uuid,
  is_update boolean NOT NULL DEFAULT false,
  telegram_message_id bigint,
  error_code text,
  lease_until timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (install_id, report_id, revision)
);
CREATE INDEX IF NOT EXISTS telegram_report_items_sending_idx ON telegram_report_items (install_id) WHERE status = 'sending';

-- One row per admitted request, for hourly rate limiting and operations; pruned after two days.
CREATE TABLE IF NOT EXISTS telegram_report_requests (
  id bigserial PRIMARY KEY,
  install_id uuid NOT NULL,
  request_id uuid,
  item_count integer NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS telegram_report_requests_install_idx ON telegram_report_requests (install_id, created_at);
CREATE INDEX IF NOT EXISTS telegram_report_requests_time_idx ON telegram_report_requests (created_at);
