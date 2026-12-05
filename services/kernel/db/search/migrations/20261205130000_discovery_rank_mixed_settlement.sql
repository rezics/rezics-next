-- migrate:up
ALTER TABLE search.discovery_rank_birth ADD COLUMN ready_witness jsonb CHECK (
  ready_witness IS NULL OR (
    primary_witness IS NOT NULL AND jsonb_typeof(ready_witness)='object'
    AND octet_length(ready_witness::text)<=1024
    AND (jsonb_typeof(ready_witness->'history')='string') IS TRUE
    AND (ready_witness->>'history') IS NOT DISTINCT FROM (primary_witness->>'history')
  )
);

CREATE FUNCTION search.discovery_rank_rearm(target text, index_uuid text, allocation uuid, scorer_history text)
RETURNS jsonb LANGUAGE sql STABLE STRICT AS $$
  SELECT jsonb_build_object('attempt',b.attempt,'revision',b.erasure_revision::text,
    'lineage',b.lineage,'ready',b.ready_witness)
  FROM search.discovery_rank_birth b
  JOIN search.book_rank_admission a ON a.singleton AND a.birth_tracking AND a.erasure_revision=b.erasure_revision
  JOIN dbos.workflow_writer_fence_domain d
    ON d.singleton AND b.lineage=core.subject_retention_store_v1()||'/'||d.restore_generation::text
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
    (0,b.prefix,b.generation,b.index_uuid,b.allocation)
    AND g.state IN ('ready','active','retiring')
  WHERE b.prefix||'discovery-g'||b.generation::text=$1 AND (b.index_uuid,b.allocation)=($2,$3)
    AND b.ready_witness->>'history'=$4
    AND NOT search.discovery_replacement_physical_pending(b.prefix,b.generation,$1)
$$;

CREATE OR REPLACE FUNCTION search.reserve_book_rank_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE admission search.book_rank_admission%ROWTYPE;
DECLARE rearm jsonb;
BEGIN
  SELECT * INTO admission FROM search.book_rank_admission WHERE singleton FOR UPDATE NOWAIT;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Book rank admission is closed' USING ERRCODE='RX002';
  END IF;
  IF admission.erasure_revision<>0 THEN
    rearm:=search.discovery_rank_rearm(NEW.physical_target,NEW.index_uuid,NEW.allocation,NEW.publication->>'scorerHistory');
    IF rearm IS NULL OR rearm IS DISTINCT FROM NEW.publication->'rearm' THEN
      RAISE EXCEPTION 'Book rank admission needs a repaired scorer' USING ERRCODE='RX002';
    END IF;
  END IF;
  IF NEW.state <> 'reserved' THEN
    RAISE EXCEPTION 'Book rank grant must start reserved' USING ERRCODE='23514';
  END IF;
  UPDATE search.book_rank_admission SET epoch=epoch+1 WHERE singleton
    RETURNING epoch,erasure_revision INTO NEW.epoch,NEW.erasure_revision;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.guard_book_rank_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Book rank admission is retained' USING ERRCODE='23514';
  END IF;
  IF NOT (
    (NEW.birth_tracking=OLD.birth_tracking AND (
      (NEW.erasure_revision=OLD.erasure_revision+1 AND NEW.epoch=OLD.epoch)
      OR (NEW.erasure_revision=OLD.erasure_revision AND NEW.epoch=OLD.epoch+1)
    ))
    OR (NOT OLD.birth_tracking AND NEW.birth_tracking AND OLD.erasure_revision>0
      AND NEW.erasure_revision=OLD.erasure_revision AND NEW.epoch=OLD.epoch)
  ) THEN
    RAISE EXCEPTION 'Book rank admission must advance one revision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.require_book_rank_drain_for_search_ack() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cutoff bigint;
BEGIN
  IF NEW.participant <> 'search' THEN RETURN NEW; END IF;
  SELECT erasure_revision INTO cutoff FROM search.book_rank_admission WHERE singleton FOR SHARE;
  IF NOT FOUND OR cutoff=0 OR EXISTS (
    SELECT FROM search.book_rank_grant WHERE erasure_revision<cutoff AND state<>'retired'
  ) THEN
    RAISE EXCEPTION 'Book rank readers are pending' USING ERRCODE='RX001';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.advance_book_rank_erasure_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE tracked boolean;
BEGIN
  UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1
    WHERE singleton AND (erasure_revision=0 OR epoch>0 OR birth_tracking);
  IF FOUND THEN RETURN NULL; END IF;
  -- An older Serializable writer can reach its first Access insert after tracking starts.
  SELECT birth_tracking OR epoch>0 OR erasure_revision=0 INTO tracked
    FROM search.book_rank_admission WHERE singleton FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Book rank admission is missing' USING ERRCODE='23514'; END IF;
  IF tracked THEN
    UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1 WHERE singleton;
  END IF;
  RETURN NULL;
END $$;

-- migrate:down
LOCK TABLE search.book_rank_grant IN ACCESS EXCLUSIVE MODE;
DO $$
BEGIN
  IF EXISTS (SELECT FROM search.book_rank_grant WHERE erasure_revision>0) THEN
    RAISE EXCEPTION 'Preserve post-erasure Book rank custody through a forward migration';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION search.advance_book_rank_erasure_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE search.book_rank_admission SET erasure_revision=erasure_revision+1
    WHERE singleton AND (erasure_revision=0 OR epoch>0 OR birth_tracking);
  IF NOT FOUND AND NOT EXISTS (SELECT FROM search.book_rank_admission WHERE singleton) THEN
    RAISE EXCEPTION 'Book rank admission is missing' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION search.require_book_rank_drain_for_search_ack() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cutoff bigint;
BEGIN
  IF NEW.participant <> 'search' THEN RETURN NEW; END IF;
  -- A committed closed gate that has never issued a grant cannot acquire one.
  IF EXISTS (SELECT FROM search.book_rank_admission WHERE singleton AND erasure_revision>0 AND epoch=0) THEN
    RETURN NEW;
  END IF;
  SELECT erasure_revision INTO cutoff FROM search.book_rank_admission WHERE singleton FOR SHARE;
  IF NOT FOUND OR cutoff=0 OR EXISTS (
    SELECT FROM search.book_rank_grant WHERE erasure_revision<cutoff AND state<>'retired'
  ) THEN
    RAISE EXCEPTION 'Book rank readers are pending' USING ERRCODE='RX001';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.guard_book_rank_admission() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Book rank admission is retained' USING ERRCODE='23514';
  END IF;
  IF NOT (
    (NEW.birth_tracking=OLD.birth_tracking AND (
      (NEW.erasure_revision=OLD.erasure_revision+1 AND NEW.epoch=OLD.epoch)
      OR (NEW.erasure_revision=0 AND OLD.erasure_revision=0 AND NEW.epoch=OLD.epoch+1)
    ))
    OR (NOT OLD.birth_tracking AND NEW.birth_tracking AND OLD.erasure_revision>0
      AND NEW.erasure_revision=OLD.erasure_revision AND NEW.epoch=OLD.epoch)
  ) THEN
    RAISE EXCEPTION 'Book rank admission must advance one revision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION search.reserve_book_rank_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE admission search.book_rank_admission%ROWTYPE;
BEGIN
  SELECT * INTO admission FROM search.book_rank_admission WHERE singleton FOR UPDATE NOWAIT;
  -- Initial grants require an empty erasure history. Reopening requires a repaired-reader proof.
  IF NOT FOUND OR admission.erasure_revision<>0 THEN
    RAISE EXCEPTION 'Book rank admission is closed' USING ERRCODE='RX002';
  END IF;
  IF NEW.state <> 'reserved' THEN
    RAISE EXCEPTION 'Book rank grant must start reserved' USING ERRCODE='23514';
  END IF;
  UPDATE search.book_rank_admission SET epoch=epoch+1 WHERE singleton
    RETURNING epoch,erasure_revision INTO NEW.epoch,NEW.erasure_revision;
  RETURN NEW;
END $$;

DROP FUNCTION search.discovery_rank_rearm(text,text,uuid,text);
ALTER TABLE search.discovery_rank_birth DROP COLUMN ready_witness;
