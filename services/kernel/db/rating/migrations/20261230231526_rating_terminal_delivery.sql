-- migrate:up
-- The source lifecycle and target contribution already have independent
-- watermarks. Claim each actor-local cleanup page once in that actor's lock.
ALTER TABLE rating.classification_ballot_actor
  ADD COLUMN cleanup_epoch integer NOT NULL DEFAULT 0,
  ADD COLUMN cleanup_position bigint NOT NULL DEFAULT 0,
  ADD COLUMN cleanup_event_seq integer NOT NULL DEFAULT 0,
  ADD CONSTRAINT classification_ballot_actor_cleanup_check CHECK
    (cleanup_epoch >= 0 AND cleanup_position >= 0 AND cleanup_event_seq BETWEEN 0 AND 999);

-- Only the exact Access deletion creates a terminal dispatch. One owner
-- retains at most one undelivered shared-vote page, never a growing array.
CREATE TABLE rating.erasure_dispatch (
    route integer NOT NULL,
    voter_id uuid NOT NULL,
    transition_id uuid NOT NULL,
    dispatch_id uuid DEFAULT gen_random_uuid() NOT NULL,
    populations uuid[] NOT NULL,
    phase text DEFAULT 'starting' NOT NULL,
    population_index integer DEFAULT 0 NOT NULL,
    delivery jsonb,
    delivery_at timestamp with time zone,
    due timestamp with time zone DEFAULT statement_timestamp() NOT NULL,
    turn bigint DEFAULT 0 NOT NULL,
    CONSTRAINT erasure_dispatch_pkey PRIMARY KEY (route,voter_id),
    CONSTRAINT erasure_dispatch_dispatch_id_key UNIQUE (dispatch_id),
    CONSTRAINT erasure_dispatch_route_check CHECK (route = get_byte(uuid_send(voter_id), 10) * 256 + get_byte(uuid_send(voter_id), 11)),
    CONSTRAINT erasure_dispatch_population_check CHECK (cardinality(populations) BETWEEN 1 AND 101 AND population_index >= 0 AND population_index < cardinality(populations)),
    CONSTRAINT erasure_dispatch_phase_check CHECK (phase IN ('starting','paging','finishing')),
    CONSTRAINT erasure_dispatch_delivery_check CHECK ((delivery IS NULL) = (delivery_at IS NULL) AND (delivery IS NULL OR (phase='paging' AND octet_length(delivery::text)<=1048576)))
);
CREATE INDEX erasure_dispatch_due_idx ON rating.erasure_dispatch(due,route,voter_id);

-- No account, transition or caller in the target marker. The random dispatch
-- key cannot reidentify an owner once its native source is retired.
CREATE TABLE rating.erasure_population (
    route integer NOT NULL,
    population_id uuid NOT NULL,
    dispatch_id uuid NOT NULL,
    finished boolean DEFAULT false NOT NULL,
    CONSTRAINT erasure_population_pkey PRIMARY KEY (route,population_id,dispatch_id),
    CONSTRAINT erasure_population_route_check CHECK (route = get_byte(uuid_send(population_id), 10) * 256 + get_byte(uuid_send(population_id), 11))
);

-- migrate:down
DROP TABLE rating.erasure_population;
DROP TABLE rating.erasure_dispatch;
ALTER TABLE rating.classification_ballot_actor
  DROP COLUMN cleanup_event_seq,
  DROP COLUMN cleanup_position,
  DROP COLUMN cleanup_epoch;
