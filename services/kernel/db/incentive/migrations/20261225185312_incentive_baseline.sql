-- migrate:up
CREATE SCHEMA incentive;

CREATE TABLE incentive.first_post (
    account_id uuid NOT NULL,
    source_event_id uuid NOT NULL,
    post_id uuid NOT NULL,
    occurred_at timestamp with time zone NOT NULL,
    policy_version smallint NOT NULL,
    source_partition integer NOT NULL,
    source_epoch bigint NOT NULL,
    source_position bigint NOT NULL,
    withdrawal_event_id uuid,
    CONSTRAINT first_post_policy_version_check CHECK ((policy_version = 1)),
    CONSTRAINT first_post_source_epoch_check CHECK ((source_epoch BETWEEN 1 AND '9007199254740991'::bigint)),
    CONSTRAINT first_post_source_partition_check CHECK (((source_partition >= 0) AND (source_partition < 4096))),
    CONSTRAINT first_post_source_position_check CHECK ((source_position > 0)),
    CONSTRAINT first_post_pkey PRIMARY KEY (account_id),
    CONSTRAINT first_post_source_event_id_key UNIQUE (source_event_id)
);

CREATE TABLE incentive.first_post_action (
    account_id uuid NOT NULL,
    kind text NOT NULL,
    action_id uuid NOT NULL,
    status text,
    owner_receipt_id text,
    reason text,
    CONSTRAINT first_post_action_check CHECK (
CASE status
    WHEN 'succeeded'::text THEN ((owner_receipt_id IS NOT NULL) AND (reason IS NULL))
    WHEN 'refused'::text THEN (NOT (reason IS DISTINCT FROM 'not_eligible'::text))
    ELSE ((status IS NULL) AND (owner_receipt_id IS NULL) AND (reason IS NULL))
END),
    CONSTRAINT first_post_action_kind_check CHECK ((kind = ANY (ARRAY['xp'::text, 'achievement'::text, 'test_credit'::text]))),
    CONSTRAINT first_post_action_owner_receipt_id_check CHECK (((owner_receipt_id IS NULL) OR (length(owner_receipt_id) BETWEEN 1 AND 512))),
    CONSTRAINT first_post_action_action_id_key UNIQUE (action_id),
    CONSTRAINT first_post_action_pkey PRIMARY KEY (account_id, kind)
);

CREATE TABLE incentive.scope_check_in (
    account_id uuid NOT NULL,
    scope_id uuid NOT NULL,
    day date NOT NULL,
    CONSTRAINT scope_check_in_pkey PRIMARY KEY (account_id, scope_id)
);

-- Foreign keys
ALTER TABLE incentive.first_post_action
    ADD CONSTRAINT first_post_action_account_id_fkey
    FOREIGN KEY (account_id)
    REFERENCES incentive.first_post(account_id) ON DELETE CASCADE;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
