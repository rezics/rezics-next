-- migrate:up
CREATE SCHEMA progression;

CREATE TABLE progression.xp_entry (
  account_id uuid NOT NULL,
  track text NOT NULL CHECK (track = 'contribution'),
  version smallint NOT NULL CHECK (version = 1),
  kind text NOT NULL,
  entry_id uuid NOT NULL UNIQUE,
  action_id uuid NOT NULL UNIQUE,
  source_event_id text UNIQUE CHECK (octet_length(source_event_id) BETWEEN 1 AND 128),
  xp_delta integer NOT NULL,
  reverses_entry_id uuid,
  reverses_kind text GENERATED ALWAYS AS (
    CASE WHEN kind = 'correction' THEN 'first_post'::text END
  ) STORED,
  correction_reason text,
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (account_id, track, version, kind),
  UNIQUE (account_id, track, version, kind, entry_id),
  FOREIGN KEY (account_id, track, version, reverses_kind, reverses_entry_id)
    REFERENCES progression.xp_entry (account_id, track, version, kind, entry_id),
  CHECK (
    (kind = 'first_post' AND xp_delta = 100 AND source_event_id IS NOT NULL
      AND reverses_entry_id IS NULL AND correction_reason IS NULL)
    OR
    (kind = 'correction' AND xp_delta = -100 AND source_event_id IS NULL
      AND reverses_entry_id IS NOT NULL AND correction_reason IS NOT NULL
      AND correction_reason IN ('source_withdrawn', 'eligibility_corrected'))
  )
);

-- migrate:down
DROP TABLE progression.xp_entry;
DROP SCHEMA progression;
