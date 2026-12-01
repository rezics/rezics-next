-- migrate:up
CREATE SCHEMA incentive;

CREATE TABLE incentive.first_post (
  account_id uuid PRIMARY KEY,
  source_event_id uuid NOT NULL UNIQUE,
  post_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  policy_version smallint NOT NULL CHECK (policy_version = 1),
  source_partition integer NOT NULL CHECK (source_partition >= 0 AND source_partition < 4096),
  source_epoch bigint NOT NULL CHECK (source_epoch BETWEEN 1 AND 9007199254740991),
  source_position bigint NOT NULL CHECK (source_position > 0)
);

CREATE TABLE incentive.first_post_action (
  account_id uuid NOT NULL REFERENCES incentive.first_post(account_id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('xp', 'achievement', 'test_credit')),
  action_id uuid NOT NULL UNIQUE,
  status text,
  owner_receipt_id text,
  reason text,
  PRIMARY KEY (account_id, kind),
  CHECK (owner_receipt_id IS NULL OR length(owner_receipt_id) BETWEEN 1 AND 512),
  CHECK (
    CASE status
      WHEN 'succeeded' THEN owner_receipt_id IS NOT NULL AND reason IS NULL
      WHEN 'refused' THEN reason IS NOT DISTINCT FROM 'not_eligible'
      ELSE status IS NULL AND owner_receipt_id IS NULL AND reason IS NULL
    END
  )
);

-- migrate:down
DROP SCHEMA incentive CASCADE;
