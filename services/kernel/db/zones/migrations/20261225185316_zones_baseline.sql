-- migrate:up
CREATE SCHEMA zones;

CREATE FUNCTION zones.clear_page_preparation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 DELETE FROM zones.page_preparation WHERE route=NEW.route AND zone_id=NEW.zone_id;
 RETURN NEW;
END;
$$;

CREATE FUNCTION zones.record_purge_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF NEW.state='deleted' AND OLD.state='active' THEN
  NEW.deletion_generation:=gen_random_uuid();NEW.deletion_transaction_id:=NEW.transaction_id;
 END IF;
 RETURN NEW;
END; $$;

CREATE TABLE zones.page_preparation (
    route integer NOT NULL,
    zone_id uuid NOT NULL,
    viewer text NOT NULL COLLATE pg_catalog."C",
    slot smallint NOT NULL,
    request text NOT NULL COLLATE pg_catalog."C",
    basis text NOT NULL COLLATE pg_catalog."C",
    generation uuid NOT NULL,
    revision bigint NOT NULL,
    "position" jsonb NOT NULL,
    CONSTRAINT page_preparation_basis_check CHECK ((basis ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT page_preparation_position_check CHECK ((octet_length(("position")::text) <= 1048576)),
    CONSTRAINT page_preparation_request_check CHECK ((request ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT page_preparation_revision_check CHECK ((revision > 0)),
    CONSTRAINT page_preparation_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT page_preparation_slot_check CHECK ((slot BETWEEN 0 AND 31)),
    CONSTRAINT page_preparation_viewer_check CHECK ((viewer ~ '^[0-9a-f]{64}$'::text)),
    CONSTRAINT page_preparation_pkey PRIMARY KEY (route, zone_id, viewer, slot)
);

CREATE TABLE zones.zone (
    route integer NOT NULL,
    zone_id uuid NOT NULL,
    revision bigint NOT NULL,
    state text NOT NULL,
    owner_id uuid,
    visibility text NOT NULL,
    configuration jsonb,
    mounts uuid[] DEFAULT '{}'::uuid[],
    release_digest text NOT NULL,
    public_ever boolean DEFAULT false NOT NULL,
    write_fenced boolean DEFAULT false NOT NULL,
    lifecycle_revision bigint DEFAULT 1 NOT NULL,
    withholding jsonb DEFAULT '{}'::jsonb NOT NULL,
    held boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    restore_until timestamp with time zone,
    created_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone NOT NULL,
    creation_transaction_id uuid NOT NULL,
    transaction_id uuid NOT NULL,
    erasure_key bigint DEFAULT nextval('semantic.erasure_record_key'::regclass) NOT NULL,
    deletion_generation uuid,
    deletion_transaction_id uuid,
    CONSTRAINT zone_check CHECK ((route = ((get_byte(uuid_send(zone_id), 10) * 256) + get_byte(uuid_send(zone_id), 11)))),
    CONSTRAINT zone_check1 CHECK (((owner_id IS NULL) OR (route = ((get_byte(uuid_send(owner_id), 10) * 256) + get_byte(uuid_send(owner_id), 11))))),
    CONSTRAINT zone_check2 CHECK (((deleted_at IS NULL) = (restore_until IS NULL))),
    CONSTRAINT zone_lifecycle_revision_check CHECK ((lifecycle_revision > 0)),
    CONSTRAINT zone_mounts_check CHECK ((cardinality(mounts) <= 16)),
    CONSTRAINT zone_revision_check CHECK ((revision > 0)),
    CONSTRAINT zone_route_check CHECK ((route BETWEEN 0 AND 65535)),
    CONSTRAINT zone_state_check CHECK ((state = ANY (ARRAY['active'::text, 'deleted'::text, 'purge_pending'::text, 'purged'::text]))),
    CONSTRAINT zone_visibility_check CHECK ((visibility = ANY (ARRAY['private'::text, 'unlisted'::text, 'public'::text]))),
    CONSTRAINT zone_pkey PRIMARY KEY (route, zone_id)
);

-- Indexes
CREATE INDEX zone_directory_keys ON zones.zone (zone_id) WHERE ((state = 'active'::text) AND (visibility = 'public'::text) AND (configuration IS NOT NULL) AND (mounts IS NOT NULL));

CREATE INDEX zone_directory_language_keys ON zones.zone (((configuration ->> 'primaryLanguage'::text)), zone_id) WHERE ((state = 'active'::text) AND (visibility = 'public'::text) AND (configuration IS NOT NULL) AND (mounts IS NOT NULL) AND ((withholding -> ''::text) IS NULL) AND ((withholding -> '/primaryLanguage'::text) IS NULL));

CREATE UNIQUE INDEX zone_erasure_key ON zones.zone (erasure_key, route);

CREATE INDEX zone_owner_keys ON zones.zone (route, owner_id, state, zone_id);

CREATE INDEX zone_record_retention_due ON zones.zone (route, zone_id) WHERE (state = 'deleted'::text);

-- Triggers
CREATE TRIGGER zone_page_preparation_invalidation AFTER UPDATE OF revision, lifecycle_revision, state, owner_id, configuration, mounts, release_digest, withholding ON zones.zone
    FOR EACH ROW EXECUTE FUNCTION zones.clear_page_preparation();

CREATE TRIGGER zone_record_purge_generation BEFORE UPDATE ON zones.zone
    FOR EACH ROW EXECUTE FUNCTION zones.record_purge_generation();

-- Foreign keys
ALTER TABLE zones.page_preparation
    ADD CONSTRAINT page_preparation_route_zone_id_fkey
    FOREIGN KEY (route, zone_id)
    REFERENCES zones.zone(route, zone_id) ON DELETE CASCADE;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'The initial database baseline cannot be rolled back';
END $$;
