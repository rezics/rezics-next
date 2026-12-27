-- migrate:up
-- One shared charge per expected shard across all visitor prefixes. An
-- unconfirmed open has no locator or due time and keeps the charge.
CREATE TABLE search.collection_visit_pit_budget (
    partition_no integer DEFAULT 0 NOT NULL,
    used integer NOT NULL,
    CONSTRAINT collection_visit_pit_budget_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT collection_visit_pit_budget_used_check CHECK (((used >= 0) AND (used <= 256))),
    CONSTRAINT collection_visit_pit_budget_pkey PRIMARY KEY (partition_no)
);

-- Independent of the result FK. A late response, deletion or retry can
-- outlive the last result row and the reuse of the visit's slot.
CREATE TABLE search.collection_visit_pit (
    partition_no integer DEFAULT 0 NOT NULL,
    episode uuid NOT NULL,
    opener uuid NOT NULL,
    prefix text NOT NULL,
    cluster_id text NOT NULL,
    target text NOT NULL,
    index_uuid text NOT NULL,
    shards integer NOT NULL,
    locator text,
    due timestamp with time zone,
    ticket uuid,
    CONSTRAINT collection_visit_pit_cluster_id_check CHECK ((octet_length(cluster_id) <= 256)),
    CONSTRAINT collection_visit_pit_due_check CHECK (((locator IS NULL) = (due IS NULL))),
    CONSTRAINT collection_visit_pit_index_uuid_check CHECK ((octet_length(index_uuid) <= 256)),
    CONSTRAINT collection_visit_pit_locator_check CHECK ((octet_length(locator) <= 81920)),
    CONSTRAINT collection_visit_pit_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT collection_visit_pit_prefix_check CHECK ((octet_length(prefix) <= 48)),
    CONSTRAINT collection_visit_pit_shards_check CHECK (((shards > 0) AND (shards <= 256))),
    CONSTRAINT collection_visit_pit_target_check CHECK ((octet_length(target) <= 96)),
    CONSTRAINT collection_visit_pit_pkey PRIMARY KEY (partition_no, episode)
);

CREATE INDEX collection_visit_pit_due ON search.collection_visit_pit (partition_no, prefix, due, episode) WHERE (due IS NOT NULL);

-- migrate:down
DROP TABLE search.collection_visit_pit;
DROP TABLE search.collection_visit_pit_budget;
