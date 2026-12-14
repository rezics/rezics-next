-- migrate:up
-- Offline opt-in for a single co-located store. A hit only vetoes a negative
-- dependency proof. It never identifies a referrer or grants access to content.
CREATE TABLE semantic.catalogue_target (
  fingerprint bytea PRIMARY KEY CHECK (octet_length(fingerprint)=32),
  referenced boolean NOT NULL,
  claimed_by uuid,
  CHECK (referenced OR claimed_by IS NOT NULL)
);
CREATE INDEX catalogue_late_reference ON semantic.catalogue_target(claimed_by)
  WHERE referenced AND claimed_by IS NOT NULL;

-- The placement clock rotates on every move, including a return to the same
-- numeric epoch. Pin it before home zero, not when a withdrawal arrives.
CREATE TABLE semantic.catalogue_origin (
  bootstrap uuid PRIMARY KEY,
  registration text COLLATE "C" NOT NULL,
  definition uuid NOT NULL,
  initial_root text NOT NULL,
  placement uuid NOT NULL,
  authority uuid NOT NULL,
  restore uuid NOT NULL,
  store text NOT NULL
);
CREATE TABLE semantic.catalogue_withdrawal (
  bootstrap uuid NOT NULL REFERENCES semantic.catalogue_origin,
  home integer NOT NULL CHECK(home BETWEEN 0 AND 4095),
  epoch integer NOT NULL,
  through_position bigint NOT NULL CHECK (through_position>0),
  change_generation bigint NOT NULL,
  target_hash bytea NOT NULL REFERENCES semantic.catalogue_target,
  reduction uuid NOT NULL,
  source_position bigint NOT NULL,
  delete_token uuid NOT NULL,
  visible_transaction uuid NOT NULL,
  visible_position bigint NOT NULL,
  PRIMARY KEY (bootstrap,home,through_position),
  CHECK (epoch>0 AND source_position>0 AND visible_position>source_position)
);
CREATE FUNCTION semantic.capture_catalogue_origin() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO semantic.catalogue_origin
  SELECT NEW.bootstrap,NEW.registration,NEW.definition,NEW.root,c.generation,a.generation,
    r.restore_generation,core.subject_retention_store_v1()
  FROM core.partition_coverage c JOIN core.publication_authority_epoch a ON a.home_no=0
  JOIN dbos.workflow_writer_fence_domain r ON r.singleton
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,NEW.definition)
  WHERE c.singleton AND c.ready AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
    AND EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) k WHERE k->>'kind'='property');
  RETURN NULL;
END $$;
CREATE TRIGGER catalogue_origin AFTER INSERT ON search.public_filter_coverage_preparation
  FOR EACH ROW WHEN (NEW.partition_no=0 AND NEW.after_home=0 AND NEW.ack_protocol=0 AND NEW.subscription_protocol=0)
  EXECUTE FUNCTION semantic.capture_catalogue_origin();
ALTER TABLE search.public_filter_coverage_preparation DISABLE TRIGGER catalogue_origin;

-- Track the full native input history, including suppressed and unselected
-- records. A UUID-shaped non-item value is a conservative false positive.
CREATE FUNCTION semantic.catalogue_targets(body jsonb) RETURNS SETOF bytea
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT DISTINCT sha256(uuid_send((v #>> '{}')::uuid))
  FROM jsonb_path_query(body, 'lax $.**.content') v
  WHERE jsonb_typeof(v)='string'
    AND (v #>> '{}') ~* '^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
$$;
CREATE FUNCTION semantic.record_catalogue_targets() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE body jsonb;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    INSERT INTO semantic.catalogue_target AS t
      SELECT sha256(uuid_send(NEW.target)),true,NULL
      WHERE NOT EXISTS (SELECT FROM semantic.catalogue_target
        WHERE fingerprint=sha256(uuid_send(NEW.target)) AND referenced)
      ON CONFLICT (fingerprint) DO UPDATE SET referenced=true WHERE NOT t.referenced;
  ELSE
    IF TG_TABLE_NAME='candidate' THEN body:=NEW.statement; ELSE body:=NEW.body; END IF;
    INSERT INTO semantic.catalogue_target AS t
      SELECT key,true,NULL FROM semantic.catalogue_targets(body) key
      WHERE NOT EXISTS (SELECT FROM semantic.catalogue_target WHERE fingerprint=key AND referenced)
      ORDER BY key
      ON CONFLICT (fingerprint) DO UPDATE SET referenced=true WHERE NOT t.referenced;
  END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER catalogue_fact AFTER INSERT OR UPDATE OF body,kind ON semantic.fact
  FOR EACH ROW WHEN (NEW.kind='statement') EXECUTE FUNCTION semantic.record_catalogue_targets();
CREATE TRIGGER catalogue_candidate AFTER INSERT OR UPDATE OF statement ON semantic.candidate
  FOR EACH ROW EXECUTE FUNCTION semantic.record_catalogue_targets();
CREATE TRIGGER catalogue_alias AFTER INSERT OR UPDATE OF target ON semantic.redirect
  FOR EACH ROW WHEN (NEW.target IS NOT NULL) EXECUTE FUNCTION semantic.record_catalogue_targets();
ALTER TABLE semantic.fact DISABLE TRIGGER catalogue_fact;
ALTER TABLE semantic.candidate DISABLE TRIGGER catalogue_candidate;
ALTER TABLE semantic.redirect DISABLE TRIGGER catalogue_alias;

-- A completed dispatch normally discards its intent and validated bulk item.
-- Preserve only the consumed token for the exact refresh-visible delete. A
-- later enrollment or settlement cannot inherit an earlier delete witness.
ALTER TABLE search.identity_writer ADD COLUMN catalogue_delete_token uuid;
CREATE FUNCTION search.retain_catalogue_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.catalogue_delete_token:=NULL;
  IF TG_OP='UPDATE' AND OLD.writer_token IS NOT NULL AND OLD.dispatch_state='dispatched'
    AND NEW.dispatch_state='settled' AND NEW.writer_token IS NULL AND NEW.closed_job IS NULL
    AND (NEW.partition_no,NEW.original_id,NEW.physical_target,NEW.incarnation,NEW.owner_epoch,
         NEW.writer_transaction_id,NEW.writer_position)=
        (OLD.partition_no,OLD.original_id,OLD.physical_target,OLD.incarnation,OLD.owner_epoch,
         OLD.writer_transaction_id,OLD.writer_position)
    AND NEW.visible_transaction_id=NEW.settled_transaction_id AND NEW.visible_position=NEW.settled_position
    AND NEW.visible_position>NEW.source_position AND NEW.source_position>=OLD.writer_position
    AND OLD.relay_intent=NEW.source_position::text||':delete' AND OLD.relay_receipt IS NOT NULL
    AND OLD.relay_receipt::jsonb->>'op'='delete'
    AND OLD.relay_receipt::jsonb->>'version'=NEW.source_position::text
    AND NEW.relay_receipt IS NULL AND NEW.relay_intent IS NULL THEN
    NEW.catalogue_delete_token:=OLD.writer_token;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER catalogue_delete BEFORE INSERT OR UPDATE ON search.identity_writer
  FOR EACH ROW EXECUTE FUNCTION search.retain_catalogue_delete();
ALTER TABLE search.identity_writer DISABLE TRIGGER catalogue_delete;

-- Install only outside serving. Do not allow an online snapshot to stand in
-- for references erased or retracted before tracking began.
CREATE FUNCTION semantic.enable_catalogue_withdrawals() RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  LOCK TABLE semantic.fact,semantic.candidate,semantic.redirect,search.public_filter_coverage_preparation
    IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM semantic.fact WHERE kind='statement') OR EXISTS (SELECT FROM semantic.candidate)
    OR EXISTS (SELECT FROM semantic.redirect) OR EXISTS (SELECT FROM search.public_filter_coverage_preparation)
  THEN RAISE EXCEPTION 'Catalogue tracking requires an empty statement and publication store'; END IF;
  ALTER TABLE search.identity_writer ENABLE ALWAYS TRIGGER catalogue_delete;
  ALTER TABLE semantic.fact ENABLE ALWAYS TRIGGER catalogue_fact;
  ALTER TABLE semantic.candidate ENABLE ALWAYS TRIGGER catalogue_candidate;
  ALTER TABLE semantic.redirect ENABLE ALWAYS TRIGGER catalogue_alias;
  ALTER TABLE search.public_filter_coverage_preparation ENABLE ALWAYS TRIGGER catalogue_origin;
END $$;

CREATE FUNCTION semantic.catalogue_origin_current(original uuid) RETURNS boolean
LANGUAGE sql STABLE STRICT AS $$
  SELECT EXISTS (
    SELECT FROM semantic.catalogue_origin o
    JOIN core.partition_coverage c ON c.singleton AND c.ready AND c.generation=o.placement
    JOIN core.publication_authority_epoch a ON a.home_no=0 AND a.generation=o.authority
    JOIN dbos.workflow_writer_fence_domain r ON r.singleton AND r.restore_generation=o.restore
    WHERE o.bootstrap=original AND o.store=core.subject_retention_store_v1()
      AND NOT EXISTS (SELECT FROM semantic.catalogue_target WHERE claimed_by=original AND referenced)
  )
$$;

-- Do not allow a vanished negative dependency or a replayed older receipt
-- to re-enable an already withdrawn publisher.
CREATE FUNCTION semantic.retain_catalogue_target() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' AND NEW.fingerprint=OLD.fingerprint AND NOT OLD.referenced
    AND NEW.referenced AND NEW.claimed_by=OLD.claimed_by THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Immutable catalogue reference' USING ERRCODE='23514';
END $$;
CREATE TRIGGER catalogue_target_history BEFORE UPDATE OR DELETE ON semantic.catalogue_target
  FOR EACH ROW EXECUTE FUNCTION semantic.retain_catalogue_target();
CREATE TRIGGER catalogue_target_reset BEFORE TRUNCATE ON semantic.catalogue_target
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();
CREATE TRIGGER catalogue_origin_history BEFORE UPDATE OR DELETE ON semantic.catalogue_origin
  FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();
CREATE TRIGGER catalogue_origin_reset BEFORE TRUNCATE ON semantic.catalogue_origin
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();
CREATE TRIGGER catalogue_receipt_history BEFORE UPDATE OR DELETE ON semantic.catalogue_withdrawal
  FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();
CREATE TRIGGER catalogue_receipt_reset BEFORE TRUNCATE ON semantic.catalogue_withdrawal
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE OR REPLACE FUNCTION semantic.public_filter_published_coverage(physical_target text, incarnation text, child_definition uuid, publication_job uuid, text_keys text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH candidates AS MATERIALIZED (
  SELECT j.* FROM search.generation_publication j
  WHERE j.partition_no=0 AND j.physical_target=$1 AND j.native_incarnation=$2
    AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
    AND ($4 IS NULL OR j.job=$4)
  LIMIT 2
)
SELECT j.job,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates j
-- Resolve every immutable publication reference by its unique native key.
-- A physical target, release or partition can host many other registrations and cuts.
JOIN LATERAL (
  SELECT b.* FROM semantic.public_filter_bootstrap b WHERE (b.partition_no,b.publication_job)=(0,j.job) LIMIT 1
) b ON j.bootstrap='0:'||b.bootstrap::text AND j.observation=b.publication_observation
  AND j.execution=b.publication_execution AND b.queried=j.observation AND b.state='adopted'
  AND b.snapshot_kind='prepared' AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN LATERAL (
  SELECT seal.step,seal.complete,seal.ack_after FROM semantic.public_filter_repair_step seal
  WHERE (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,b.publication_execution)
    AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL LIMIT 1
) seal ON seal.complete AND seal.ack_after=4096
JOIN LATERAL (
  SELECT o.* FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,j.observation) LIMIT 1
) o ON o.consumer_bootstrap=j.bootstrap AND o.prepared_build=j.bootstrap AND o.state='open'
  AND o.expires_at>extract(epoch FROM statement_timestamp())*1000
JOIN LATERAL (
  SELECT r.* FROM search.public_filter_registration r WHERE (r.partition_no,r.id)=(0,o.registration) LIMIT 1
) r ON r.physical_target=j.physical_target AND r.state='active'
JOIN LATERAL (
  SELECT t.incarnation FROM search.public_filter_target t WHERE (t.partition_no,t.physical_target)=(0,r.physical_target) LIMIT 1
) t ON t.incarnation=j.native_incarnation
JOIN LATERAL (
  SELECT d.* FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,b.read_definition) LIMIT 1
) d ON d.read_definition::text=j.binding->>'readDefinition' AND d.release_digest=j.consumer->>'meaningDigest'
JOIN LATERAL (
  SELECT child.* FROM semantic.public_filter_read_definition child WHERE (child.partition_no,child.read_definition)=(0,$3) LIMIT 1
) child ON (child.source_id,child.configuration,child.release_digest)=(d.source_id,d.configuration,d.release_digest)
  AND child.coverage_keys IS NOT NULL
CROSS JOIN LATERAL (
  SELECT s.owner_epoch FROM semantic.public_filter_source s
  WHERE (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration) LIMIT 1
) s
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN LATERAL (
  SELECT c.* FROM search.public_filter_coverage_preparation c
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap) LIMIT 1
) c ON c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN LATERAL (
  SELECT last_home.root FROM search.public_filter_original_home(0,r.id,b.bootstrap,4095) last_home LIMIT 1
) last_home ON last_home.root=c.root
WHERE (SELECT count(*) FROM candidates)=1
  AND (c.ack_protocol=0 OR EXISTS (
    SELECT FROM semantic.public_filter_ack_origin(r.id,b.bootstrap) m
    WHERE (m.job,m.observation,m.execution,m.terminal,m.ack_after)=(j.job,j.observation,j.execution,seal.step,4096)
  ))
  AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
  AND NOT EXISTS (
    SELECT FROM semantic.catalogue_origin origin WHERE origin.bootstrap=b.bootstrap
      AND NOT semantic.catalogue_origin_current(origin.bootstrap)
  )
  AND (NOT EXISTS (SELECT FROM semantic.catalogue_withdrawal a WHERE a.bootstrap=b.bootstrap)
    OR EXISTS (SELECT FROM semantic.catalogue_origin o WHERE o.bootstrap=b.bootstrap))
  AND child.coverage_keys <@ (d.coverage_keys || $5)
$_$;

-- migrate:down
DO $$ BEGIN
  IF EXISTS (SELECT FROM semantic.catalogue_origin) THEN
    RAISE EXCEPTION 'Cannot discard an enrolled catalogue receiver';
  END IF;
END $$;
CREATE OR REPLACE FUNCTION semantic.public_filter_published_coverage(physical_target text, incarnation text, child_definition uuid, publication_job uuid, text_keys text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH candidates AS MATERIALIZED (
  SELECT j.* FROM search.generation_publication j
  WHERE j.partition_no=0 AND j.physical_target=$1 AND j.native_incarnation=$2
    AND j.family='subjects' AND j.phase='active' AND j.fence IS NULL
    AND ($4 IS NULL OR j.job=$4)
  LIMIT 2
)
SELECT j.job,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates j
-- Resolve every immutable publication reference by its unique native key.
-- A physical target, release or partition can host many other registrations and cuts.
JOIN LATERAL (
  SELECT b.* FROM semantic.public_filter_bootstrap b WHERE (b.partition_no,b.publication_job)=(0,j.job) LIMIT 1
) b ON j.bootstrap='0:'||b.bootstrap::text AND j.observation=b.publication_observation
  AND j.execution=b.publication_execution AND b.queried=j.observation AND b.state='adopted'
  AND b.snapshot_kind='prepared' AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN LATERAL (
  SELECT seal.step,seal.complete,seal.ack_after FROM semantic.public_filter_repair_step seal
  WHERE (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,b.publication_execution)
    AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL LIMIT 1
) seal ON seal.complete AND seal.ack_after=4096
JOIN LATERAL (
  SELECT o.* FROM search.public_filter_observation o WHERE (o.partition_no,o.observation)=(0,j.observation) LIMIT 1
) o ON o.consumer_bootstrap=j.bootstrap AND o.prepared_build=j.bootstrap AND o.state='open'
  AND o.expires_at>extract(epoch FROM statement_timestamp())*1000
JOIN LATERAL (
  SELECT r.* FROM search.public_filter_registration r WHERE (r.partition_no,r.id)=(0,o.registration) LIMIT 1
) r ON r.physical_target=j.physical_target AND r.state='active'
JOIN LATERAL (
  SELECT t.incarnation FROM search.public_filter_target t WHERE (t.partition_no,t.physical_target)=(0,r.physical_target) LIMIT 1
) t ON t.incarnation=j.native_incarnation
JOIN LATERAL (
  SELECT d.* FROM semantic.public_filter_read_definition d WHERE (d.partition_no,d.read_definition)=(0,b.read_definition) LIMIT 1
) d ON d.read_definition::text=j.binding->>'readDefinition' AND d.release_digest=j.consumer->>'meaningDigest'
JOIN LATERAL (
  SELECT child.* FROM semantic.public_filter_read_definition child WHERE (child.partition_no,child.read_definition)=(0,$3) LIMIT 1
) child ON (child.source_id,child.configuration,child.release_digest)=(d.source_id,d.configuration,d.release_digest)
  AND child.coverage_keys IS NOT NULL
CROSS JOIN LATERAL (
  SELECT s.owner_epoch FROM semantic.public_filter_source s
  WHERE (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration) LIMIT 1
) s
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN LATERAL (
  SELECT c.* FROM search.public_filter_coverage_preparation c
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap) LIMIT 1
) c ON c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN LATERAL (
  SELECT last_home.root FROM search.public_filter_original_home(0,r.id,b.bootstrap,4095) last_home LIMIT 1
) last_home ON last_home.root=c.root
WHERE (SELECT count(*) FROM candidates)=1
  AND (c.ack_protocol=0 OR EXISTS (
    SELECT FROM semantic.public_filter_ack_origin(r.id,b.bootstrap) m
    WHERE (m.job,m.observation,m.execution,m.terminal,m.ack_after)=(j.job,j.observation,j.execution,seal.step,4096)
  ))
  AND '["scope","catalogue-text"]'=ANY(d.coverage_keys)
  AND child.coverage_keys <@ (d.coverage_keys || $5)
$_$;

DROP TRIGGER catalogue_delete ON search.identity_writer;
DROP FUNCTION search.retain_catalogue_delete();
ALTER TABLE search.identity_writer DROP COLUMN catalogue_delete_token;
DROP TRIGGER catalogue_origin ON search.public_filter_coverage_preparation;
DROP TRIGGER catalogue_candidate ON semantic.candidate;
DROP TRIGGER catalogue_fact ON semantic.fact;
DROP TRIGGER catalogue_alias ON semantic.redirect;
DROP FUNCTION semantic.enable_catalogue_withdrawals();
DROP FUNCTION semantic.capture_catalogue_origin();
DROP FUNCTION semantic.record_catalogue_targets();
DROP FUNCTION semantic.catalogue_targets(jsonb);
DROP FUNCTION semantic.catalogue_origin_current(uuid);
DROP TABLE semantic.catalogue_withdrawal,semantic.catalogue_origin,semantic.catalogue_target;
DROP FUNCTION semantic.retain_catalogue_target();
