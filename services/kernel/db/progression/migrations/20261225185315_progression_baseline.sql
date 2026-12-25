-- migrate:up
CREATE SCHEMA progression;

CREATE TABLE progression.check_in_xp_correction (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    grant_entry_id uuid NOT NULL,
    action_id uuid NOT NULL,
    reason text NOT NULL,
    xp_delta smallint NOT NULL,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT check_in_xp_correction_reason_check CHECK ((reason = ANY (ARRAY['source_withdrawn'::text, 'eligibility_corrected'::text]))),
    CONSTRAINT check_in_xp_correction_scope_id_check CHECK ((scope_id <> '00000000-0000-0000-0000-000000000000'::uuid)),
    CONSTRAINT check_in_xp_correction_xp_delta_check CHECK ((xp_delta = '-25'::integer)),
    CONSTRAINT check_in_xp_correction_action_id_key UNIQUE (action_id),
    CONSTRAINT check_in_xp_correction_pkey PRIMARY KEY (grant_entry_id)
);

CREATE TABLE progression.check_in_xp_entry (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    day date NOT NULL,
    version smallint NOT NULL,
    entry_id uuid NOT NULL,
    subject_id uuid NOT NULL,
    candidate_id uuid NOT NULL,
    adoption_revision integer NOT NULL,
    xp_delta smallint NOT NULL,
    CONSTRAINT check_in_xp_entry_adoption_revision_check CHECK ((adoption_revision > 0)),
    CONSTRAINT check_in_xp_entry_version_check CHECK ((version = 1)),
    CONSTRAINT check_in_xp_entry_xp_delta_check CHECK ((xp_delta = 25)),
    CONSTRAINT check_in_xp_entry_account_id_scope_id_subject_id_candidate__key UNIQUE (account_id, scope_id, subject_id, candidate_id),
    CONSTRAINT check_in_xp_entry_entry_id_key UNIQUE (entry_id),
    CONSTRAINT check_in_xp_entry_pkey PRIMARY KEY (account_id, scope_id, day),
    CONSTRAINT check_in_xp_entry_scope_entry_key UNIQUE (account_id, scope_id, entry_id)
);

CREATE TABLE progression.check_in_xp_total (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    total_xp bigint NOT NULL,
    CONSTRAINT check_in_xp_total_total_xp_check CHECK (((total_xp >= 0) AND (total_xp <= '9007199254740900'::bigint) AND ((total_xp % (25)::bigint) = 0))),
    CONSTRAINT check_in_xp_total_pkey PRIMARY KEY (account_id, scope_id)
);

CREATE TABLE progression.xp_entry (
    account_id uuid NOT NULL,
    track text NOT NULL,
    version smallint NOT NULL,
    kind text NOT NULL,
    entry_id uuid NOT NULL,
    action_id uuid NOT NULL,
    source_event_id text,
    xp_delta integer NOT NULL,
    reverses_entry_id uuid,
    reverses_kind text GENERATED ALWAYS AS (
CASE
    WHEN (kind = 'correction'::text) THEN 'first_post'::text
    ELSE NULL::text
END) STORED,
    correction_reason text,
    recorded_at timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    CONSTRAINT xp_entry_check CHECK ((((kind = 'first_post'::text) AND (xp_delta = 100) AND (source_event_id IS NOT NULL) AND (reverses_entry_id IS NULL) AND (correction_reason IS NULL)) OR ((kind = 'correction'::text) AND (xp_delta = '-100'::integer) AND (source_event_id IS NULL) AND (reverses_entry_id IS NOT NULL) AND (correction_reason IS NOT NULL) AND (correction_reason = ANY (ARRAY['source_withdrawn'::text, 'eligibility_corrected'::text]))))),
    CONSTRAINT xp_entry_source_event_id_check CHECK ((octet_length(source_event_id) BETWEEN 1 AND 128)),
    CONSTRAINT xp_entry_track_check CHECK ((track = 'contribution'::text)),
    CONSTRAINT xp_entry_version_check CHECK ((version = 1)),
    CONSTRAINT xp_entry_account_id_track_version_kind_entry_id_key UNIQUE (account_id, track, version, kind, entry_id),
    CONSTRAINT xp_entry_action_id_key UNIQUE (action_id),
    CONSTRAINT xp_entry_entry_id_key UNIQUE (entry_id),
    CONSTRAINT xp_entry_pkey PRIMARY KEY (account_id, track, version, kind),
    CONSTRAINT xp_entry_source_event_id_key UNIQUE (source_event_id)
);

-- Indexes
CREATE INDEX check_in_xp_correction_scope_recent_idx ON progression.check_in_xp_correction (account_id, scope_id, recorded_at DESC, grant_entry_id DESC);

-- Foreign keys
ALTER TABLE progression.check_in_xp_correction
    ADD CONSTRAINT check_in_xp_correction_award_fkey
    FOREIGN KEY (account_id, scope_id, grant_entry_id)
    REFERENCES progression.check_in_xp_entry(account_id, scope_id, entry_id) ON DELETE CASCADE;

ALTER TABLE progression.xp_entry
    ADD CONSTRAINT xp_entry_account_id_track_version_reverses_kind_reverses_e_fkey
    FOREIGN KEY (account_id, track, version, reverses_kind, reverses_entry_id)
    REFERENCES progression.xp_entry(account_id, track, version, kind, entry_id);

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
