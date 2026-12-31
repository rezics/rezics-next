-- migrate:up
-- Only the two original effects can schedule a native erasure. A repair read
-- or a historical header cannot enqueue itself by being present.
ALTER TABLE search.erasure_progress
  ADD COLUMN personal_requested boolean DEFAULT false NOT NULL,
  ADD COLUMN copies_requested boolean DEFAULT false NOT NULL,
  ADD COLUMN due_at timestamp with time zone,
  ADD COLUMN attempt uuid;
CREATE INDEX erasure_progress_due ON search.erasure_progress (due_at, partition_no, account_id)
  WHERE due_at IS NOT NULL AND NOT acked;

-- Continuous arrivals cannot displace the oldest due revision. Expired leases
-- rejoin by lease time, without paging over live claims or other prefixes.
CREATE INDEX public_preparation_dispatch ON search.public_preparation
  (partition_no, prefix, (GREATEST(due_at,lease_until)), id) WHERE kind IN ('population','repair');

DROP INDEX search.scope_preparation_due;
CREATE INDEX scope_preparation_due ON search.scope_preparation
  (partition_no, prefix, (GREATEST(due_at,lease_until)), scope_id) WHERE state='capture';

-- Expiry seeks the oldest due home. Its own command deletes at most 100 keys.
CREATE INDEX recent_search_due_home ON search.recent_search (expires_at, partition_no);

CREATE TABLE search.trending_withdrawal (
  source_id uuid PRIMARY KEY,
  due_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
  attempt uuid
);
CREATE INDEX trending_withdrawal_due ON search.trending_withdrawal (due_at, source_id);

-- Knowledge needs a current Content decision outside the relay transaction.
CREATE TABLE search.knowledge_discovery_due (
  document_id uuid NOT NULL,
  publication_id uuid NOT NULL,
  due_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
  attempt uuid,
  PRIMARY KEY (document_id, publication_id)
);
CREATE INDEX knowledge_discovery_due_time ON search.knowledge_discovery_due (due_at, document_id, publication_id);

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT FROM search.erasure_progress WHERE due_at IS NOT NULL AND NOT acked)
    OR EXISTS (SELECT FROM search.trending_withdrawal)
    OR EXISTS (SELECT FROM search.knowledge_discovery_due)
  THEN RAISE EXCEPTION 'Search native deliveries are still pending'; END IF;
END $$;
DROP TABLE search.knowledge_discovery_due;
DROP TABLE search.trending_withdrawal;
DROP INDEX search.recent_search_due_home;
DROP INDEX search.scope_preparation_due;
CREATE INDEX scope_preparation_due ON search.scope_preparation (prefix,due_at,scope_id) WHERE state='capture';
DROP INDEX search.public_preparation_dispatch;
DROP INDEX search.erasure_progress_due;
ALTER TABLE search.erasure_progress DROP COLUMN attempt, DROP COLUMN due_at,
  DROP COLUMN copies_requested, DROP COLUMN personal_requested;
