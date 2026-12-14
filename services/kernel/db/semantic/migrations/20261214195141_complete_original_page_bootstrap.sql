-- migrate:up
-- Defer only transitions out of an empty visible population. An ordinary
-- second or later birth never queues this check, regardless of home size.
DROP TRIGGER subject_page_bootstrap_population ON semantic.partition_subjects;

CREATE OR REPLACE FUNCTION semantic.subject_page_bootstrap_population() RETURNS trigger
    LANGUAGE plpgsql
    SET enable_seqscan TO 'off'
    AS $$
DECLARE
  original record;
  birth_xid xid;
BEGIN
  -- The first visible row need not be the first physical row. Inspect the
  -- same unfiltered source order as the bootstrap, stopping at a second key.
  IF TG_OP='UPDATE' AND NEW.visible=1 AND NEW.canonical_count=1
     AND nullif(current_setting('semantic.erasure_native_transaction',true),'') IS NOT NULL THEN
    birth_xid:=pg_current_xact_id()::xid;
    SELECT candidate.*,count(*) OVER () AS physical INTO original
    FROM (
      SELECT s.route,s.subject_id,s.recorded_transaction_id,s.visibility,s.xmin AS native_xid
      FROM semantic.subject s
      WHERE s.route>=NEW.partition_no*16 AND s.route<(NEW.partition_no+1)*16
      ORDER BY s.route,s.subject_id LIMIT 2
    ) candidate
    LIMIT 1;
    IF FOUND AND original.physical=1 AND original.native_xid=birth_xid AND original.visibility='visible'
       AND original.recorded_transaction_id::text=current_setting('semantic.erasure_native_transaction',true) THEN
      -- An initial Page is complete only after its components have been
      -- installed. Never rely on the empty ready point or a retained Page.
      PERFORM 1 FROM semantic.revision r, semantic.erasure_source_commit c, semantic.subject_page_publication p
      WHERE (r.route,r.subject_id,r.revision)=(original.route,original.subject_id,1)
        AND r.xmin=birth_xid AND r.kind='create' AND r.recorded_transaction_id=original.recorded_transaction_id
        AND (c.partition_no,c.transaction_id)=(NEW.partition_no,original.recorded_transaction_id)
        AND c.xmin=birth_xid
        AND (p.route,p.subject_id)=(original.route,original.subject_id) AND p.xmin=birth_xid
        AND p.generation=1 AND p.readiness='ready' AND p.change_position>0
        AND p.completed_position=p.change_position AND p.evidence='known';
      IF FOUND THEN RETURN NEW; END IF;
    END IF;
  END IF;
  UPDATE semantic.subject_page_bootstrap
  SET version=version+1, source_key=NULL, state='pending', available_at=now(), worker=NULL, lease_until=NULL
  WHERE partition_no=NEW.partition_no AND state='done';
  RETURN NEW;
END $$;

CREATE TRIGGER subject_page_bootstrap_population AFTER INSERT ON semantic.partition_subjects FOR EACH ROW WHEN ((new.visible > 0)) EXECUTE FUNCTION semantic.subject_page_bootstrap_population();
CREATE CONSTRAINT TRIGGER subject_page_bootstrap_transition AFTER UPDATE OF visible ON semantic.partition_subjects DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (((old.visible = 0) AND (new.visible > 0))) EXECUTE FUNCTION semantic.subject_page_bootstrap_population();

-- migrate:down
DROP TRIGGER subject_page_bootstrap_transition ON semantic.partition_subjects;
DROP TRIGGER subject_page_bootstrap_population ON semantic.partition_subjects;

CREATE OR REPLACE FUNCTION semantic.subject_page_bootstrap_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF NEW.visible>0 AND (TG_OP='INSERT' OR OLD.visible=0) THEN
    UPDATE semantic.subject_page_bootstrap
    SET version=version+1, source_key=NULL, state='pending', available_at=now(), worker=NULL, lease_until=NULL
    WHERE partition_no=NEW.partition_no AND state='done';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER subject_page_bootstrap_population AFTER INSERT OR UPDATE OF visible ON semantic.partition_subjects FOR EACH ROW EXECUTE FUNCTION semantic.subject_page_bootstrap_population();
