-- migrate:up
ALTER TABLE progression.check_in_xp_entry
  ADD CONSTRAINT check_in_xp_entry_scope_entry_key UNIQUE (account_id, scope_id, entry_id);

CREATE TABLE progression.check_in_xp_correction (
  account_id uuid NOT NULL,
  scope_id uuid NOT NULL CHECK (scope_id <> '00000000-0000-0000-0000-000000000000'::uuid),
  grant_entry_id uuid PRIMARY KEY,
  action_id uuid NOT NULL UNIQUE,
  reason text NOT NULL CHECK (reason IN ('source_withdrawn', 'eligibility_corrected')),
  xp_delta smallint NOT NULL CHECK (xp_delta = -25),
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  CONSTRAINT check_in_xp_correction_award_fkey FOREIGN KEY (account_id, scope_id, grant_entry_id)
    REFERENCES progression.check_in_xp_entry (account_id, scope_id, entry_id) ON DELETE CASCADE
);

CREATE INDEX check_in_xp_correction_scope_recent_idx
  ON progression.check_in_xp_correction (account_id, scope_id, recorded_at DESC, grant_entry_id DESC);

-- migrate:down
DROP TABLE progression.check_in_xp_correction;
ALTER TABLE progression.check_in_xp_entry DROP CONSTRAINT check_in_xp_entry_scope_entry_key;
