-- migrate:up
-- Record the origin before opening a writer. An installed store with earlier
-- traffic cannot acquire a beginning-of-history certificate by installing code.
LOCK TABLE core.partition, core.receipt, core.outbox, core.history_locator IN SHARE ROW EXCLUSIVE MODE;
ALTER TABLE core.receipt ADD COLUMN history_kind_id bigint, ADD COLUMN history_roles integer;
ALTER TABLE core.outbox ADD COLUMN history_roles integer;

ALTER TABLE core.history_family_definition
    DROP CONSTRAINT history_family_definition_sources_check,
    ADD CONSTRAINT history_family_definition_sources_check CHECK (jsonb_typeof(sources)='array' AND jsonb_array_length(sources) BETWEEN 1 AND 256);

CREATE TABLE core.history_writer_home (
    partition_no integer PRIMARY KEY,
    origin_id uuid DEFAULT gen_random_uuid() NOT NULL,
    node text NOT NULL,
    epoch integer NOT NULL,
    gap text,
    CONSTRAINT history_writer_home_gap_check CHECK (octet_length(gap) BETWEEN 1 AND 160)
);

INSERT INTO core.history_writer_home (partition_no,node,epoch,gap)
SELECT p.partition_no,p.node,p.epoch,
       CASE WHEN p.write_state<>'active' OR p.epoch<>1 OR p.position<>0
             OR EXISTS (SELECT FROM core.receipt r WHERE r.partition_no=p.partition_no)
             OR EXISTS (SELECT FROM core.outbox o WHERE o.partition_no=p.partition_no)
             OR EXISTS (SELECT FROM core.history_locator l WHERE l.partition_no=p.partition_no)
            THEN 'historical-writer-origin-unavailable' END
FROM core.partition p;

-- Only the installed owner composition can use the physical cut. An arbitrary
-- family definition or ad hoc registration still owes explicit owner evidence.
CREATE TABLE core.history_writer_policy (
    singleton boolean PRIMARY KEY CHECK (singleton),
    registry_digest text NOT NULL
);

-- All declared producers share these physical writers. A single immutable cut
-- per sealed account/home binds the source and SDK observations to the exact
-- roster and original obligation, without copying a roster for every account.
CREATE TABLE core.history_writer_cut (
    partition_no integer NOT NULL,
    account_route integer NOT NULL,
    account_id uuid NOT NULL,
    barrier_version integer NOT NULL,
    barrier_at text NOT NULL,
    origin_id uuid NOT NULL,
    partition_epoch integer NOT NULL,
    source_position bigint NOT NULL,
    sdk_cut text NOT NULL,
    registry_digest text NOT NULL,
    domain_generation bigint NOT NULL,
    PRIMARY KEY (partition_no, account_route, account_id),
    CONSTRAINT history_writer_cut_sdk_cut_check CHECK (octet_length(sdk_cut) BETWEEN 1 AND 256)
);

-- The command executor supplies counts from validated scopes, independently
-- of the caller's payload. Reconstruct the physical coordinates after all
-- corresponding inverse roles have been installed in the same transaction.
-- Missing or unsupported declarations permanently charge this writer. A later
-- payload deletion, an empty scan or a new registry cannot remove the charge.
CREATE FUNCTION core.history_require_writer() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source bytea; kind text; producer text; actual integer;
BEGIN
  IF TG_TABLE_NAME='outbox' THEN
    kind:='outbox-event/v1';
    producer:=NEW.type;
    IF NEW.history_roles=0 AND NEW.subject IS NULL THEN RETURN NULL; END IF;
    IF NEW.history_roles BETWEEN 1 AND 64 AND NEW.event_seq BETWEEN 0 AND 999 THEN
      source:=decode('0102','hex') || int2send(NEW.partition_no::smallint) || int8send(NEW.position)
              || int2send(NEW.event_seq::smallint);
    END IF;
  ELSE
    kind:='command-receipt/v1';
    producer:=NEW.command_kind;
    IF NEW.history_roles BETWEEN 1 AND 64 AND NEW.history_kind_id BETWEEN 1 AND 4294967295
       AND NEW.idempotency_key ~ '^rk1[.](0|[1-9][0-9]{0,2})[.][a-zA-Z0-9_-]{43}$' THEN
      source:=decode('0101','hex') || int2send(NEW.partition_no::smallint)
       || CASE WHEN NEW.principal_kind='account' THEN decode('01','hex') ELSE decode('00','hex') END
       || uuid_send(NEW.principal_id) || substring(int8send(NEW.history_kind_id) from 5 for 4)
       || int2send(split_part(NEW.idempotency_key,'.',2)::smallint)
       || decode(translate(split_part(NEW.idempotency_key,'.',3),'-_','+/') || '=', 'base64');
    END IF;
  END IF;
  IF source IS NOT NULL THEN
    SELECT count(*) INTO actual FROM (
      SELECT FROM core.history_locator l
        WHERE l.partition_no=NEW.partition_no AND l.artifact_type=kind AND l.locator=source
          AND l.minimizer_version=1 AND l.roles>0 LIMIT 65
    ) AS roles;
    IF actual=NEW.history_roles THEN RETURN NULL; END IF;
  END IF;
  UPDATE core.history_writer_home SET gap=kind||':'||
    CASE WHEN producer ~ '^[a-z][a-zA-Z0-9_.:-]{0,95}$' THEN producer ELSE 'unknown' END||':source-unverified'
  WHERE partition_no=NEW.partition_no AND (gap IS NULL OR gap='historical-writer-origin-unavailable');
  IF FOUND THEN UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton; END IF;
  RETURN NULL;
END;
$$;

-- The first seal and its monotone completion cannot revoke a certificate:
-- that certificate could only exist after the same prefix had been sealed.
-- Resetting every other family on each first seal makes independent scans
-- continually replay the prefix. Loss or replacement still revokes all proof.
CREATE FUNCTION core.history_seal_invalidated() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='DELETE' THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  ELSIF (NEW.partition_no,NEW.account_route,NEW.account_id) IS DISTINCT FROM
        (OLD.partition_no,OLD.account_route,OLD.account_id) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
    PERFORM core.history_family_touch(NEW.account_route,NEW.account_id);
  ELSIF OLD.phase<>'open' AND
      (OLD.barrier_id IS DISTINCT FROM NEW.barrier_id OR NEW.phase='open'
        OR (OLD.phase='complete' AND NEW.phase<>'complete')) THEN
    PERFORM core.history_family_touch(OLD.account_route,OLD.account_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER history_family_seal_changed AFTER DELETE OR UPDATE ON core.history_seal
    FOR EACH ROW EXECUTE FUNCTION core.history_seal_invalidated();

CREATE CONSTRAINT TRIGGER history_outbox_writer AFTER INSERT ON core.outbox
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();
ALTER TABLE core.outbox ENABLE ALWAYS TRIGGER history_outbox_writer;
CREATE CONSTRAINT TRIGGER history_receipt_writer AFTER INSERT ON core.receipt
    DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION core.history_require_writer();
ALTER TABLE core.receipt ENABLE ALWAYS TRIGGER history_receipt_writer;

UPDATE core.history_family_domain SET generation=generation+1 WHERE singleton;

-- migrate:down
DO $$ BEGIN
    RAISE EXCEPTION 'Preserve History writer cuts and restore the previous compatible runtime';
END $$;
