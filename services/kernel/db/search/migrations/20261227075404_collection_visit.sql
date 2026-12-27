-- migrate:up
-- Search-local, bounded across all prefixes. Expired and retired orders occupy
-- their slot until the last child has been reclaimed. No owner or client key.
CREATE TABLE search.collection_visit (
    partition_no integer DEFAULT 0 NOT NULL,
    episode uuid NOT NULL,
    slot integer NOT NULL,
    binding bytea NOT NULL,
    version bigint DEFAULT 0 NOT NULL,
    lease uuid,
    lease_until timestamp with time zone,
    expires_at timestamp with time zone NOT NULL,
    retired boolean DEFAULT false NOT NULL,
    complete boolean DEFAULT false NOT NULL,
    checkpoint text,
    reader text,
    watermark text,
    result_count integer DEFAULT 0 NOT NULL,
    charged_bytes integer DEFAULT 0 NOT NULL,
    CONSTRAINT collection_visit_binding_check CHECK ((octet_length(binding) = 32)),
    CONSTRAINT collection_visit_charged_bytes_check CHECK (((charged_bytes >= 0) AND (charged_bytes <= 67108864))),
    CONSTRAINT collection_visit_checkpoint_check CHECK ((octet_length(checkpoint) <= 2048)),
    CONSTRAINT collection_visit_lease_check CHECK (((lease IS NULL) = (lease_until IS NULL))),
    CONSTRAINT collection_visit_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT collection_visit_reader_check CHECK ((octet_length(reader) <= 65536)),
    CONSTRAINT collection_visit_result_count_check CHECK ((result_count >= 0)),
    CONSTRAINT collection_visit_slot_check CHECK (((slot >= 0) AND (slot < 256))),
    CONSTRAINT collection_visit_version_check CHECK ((version >= 0)),
    CONSTRAINT collection_visit_watermark_check CHECK ((octet_length(watermark) <= 2048)),
    CONSTRAINT collection_visit_pkey PRIMARY KEY (partition_no, episode),
    CONSTRAINT collection_visit_slot_key UNIQUE (partition_no, slot)
);

CREATE TABLE search.collection_visit_result (
    partition_no integer DEFAULT 0 NOT NULL,
    episode uuid NOT NULL,
    terminal uuid NOT NULL,
    original uuid NOT NULL,
    occurrence uuid NOT NULL,
    order_key bytea NOT NULL,
    CONSTRAINT collection_visit_result_order_key_check CHECK (((octet_length(order_key) >= 1) AND (octet_length(order_key) <= 1546))),
    CONSTRAINT collection_visit_result_partition_no_check CHECK ((partition_no = 0)),
    CONSTRAINT collection_visit_result_pkey PRIMARY KEY (partition_no, episode, terminal),
    CONSTRAINT collection_visit_result_visit_fkey FOREIGN KEY (partition_no, episode) REFERENCES search.collection_visit(partition_no, episode)
);

CREATE UNIQUE INDEX collection_visit_binding ON search.collection_visit (partition_no, binding) WHERE (NOT retired);
CREATE INDEX collection_visit_expiry ON search.collection_visit (partition_no, expires_at, episode);
CREATE INDEX collection_visit_page ON search.collection_visit_result (partition_no, episode, order_key, terminal);

-- migrate:down
DROP TABLE search.collection_visit_result;
DROP TABLE search.collection_visit;
