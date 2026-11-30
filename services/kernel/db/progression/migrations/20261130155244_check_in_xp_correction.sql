-- migrate:up
CREATE TABLE progression.check_in_xp_correction (
  grant_entry_id uuid PRIMARY KEY REFERENCES progression.check_in_xp_entry (entry_id) ON DELETE CASCADE,
  action_id uuid NOT NULL UNIQUE,
  reason text NOT NULL CHECK (reason IN ('source_withdrawn', 'eligibility_corrected')),
  xp_delta smallint NOT NULL CHECK (xp_delta = -25),
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);

-- migrate:down
DROP TABLE progression.check_in_xp_correction;
