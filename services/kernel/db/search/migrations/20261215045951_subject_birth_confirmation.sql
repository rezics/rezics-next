-- migrate:up
-- The visibility coordinate can be an observed active cut with its own
-- transaction UUID. It does not name any event at that position. A later
-- cancelled writer retains the last visibility and its original kind.
ALTER TABLE search.identity_writer
  ADD COLUMN visible_as_observation boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT identity_writer_visible_cut CHECK (NOT visible_as_observation OR
    (visible_transaction_id IS NOT NULL AND source_position IS NOT NULL AND source_position<=visible_position));

-- An enrollment invalidates the old repair proof before dispatch. No
-- pending token can certify a winner. Permit an equal cut only for the
-- same reserved initial ACK, with no previous visible or repaired copy.
CREATE OR REPLACE TRIGGER public_filter_repair_writer_update_revision
AFTER UPDATE ON search.identity_writer
FOR EACH ROW WHEN (
  OLD.writer_token IS NULL
  OR OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.original_id,OLD.incarnation,OLD.owner_epoch,OLD.closed_job)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.original_id,NEW.incarnation,NEW.owner_epoch,NEW.closed_job)
  OR (NEW.writer_token IS NULL AND (
    OLD.dispatch_state='dispatched' AND OLD.relay_intent IS NOT NULL AND OLD.relay_receipt IS NOT NULL
    AND NEW.dispatch_state='settled' AND NEW.relay_intent IS NULL AND NEW.relay_receipt IS NULL
    AND ROW(OLD.repair_locator,OLD.repair_action,OLD.repair_receipt,OLD.repair_account) IS NULL
    AND ROW(NEW.repair_locator,NEW.repair_action,NEW.repair_receipt,NEW.repair_account) IS NULL
    AND (OLD.writer_transaction_id,OLD.writer_position)
      IS NOT DISTINCT FROM (NEW.writer_transaction_id,NEW.writer_position)
    AND NEW.source_position>=OLD.writer_position
    AND NEW.visible_transaction_id=NEW.settled_transaction_id
    AND NEW.visible_position=NEW.settled_position
    AND ((NOT NEW.visible_as_observation AND NEW.visible_position>NEW.source_position)
      OR (NEW.visible_as_observation AND NEW.visible_position>=NEW.source_position
        AND OLD.reservation_origin IS NOT NULL AND OLD.reserved_at IS NOT NULL
        AND (NEW.reservation_origin,NEW.reservation_position,NEW.reservation_revision,NEW.reserved_at)
          = (OLD.reservation_origin,OLD.reservation_position,OLD.reservation_revision,OLD.reserved_at)
        AND OLD.source_position IS NULL AND OLD.visible_transaction_id IS NULL AND OLD.closed_job IS NULL))
  ) IS NOT TRUE)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();

-- Only the two operation bindings select the mode. The payload cannot.
CREATE FUNCTION search.finish_subject_birth(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb, observe boolean) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE
  target text := payload->>'target';
  original uuid := (payload->>'original')::uuid;
  token uuid := (payload->>'token')::uuid;
  allocation text := payload->>'incarnation';
  source_at bigint := (payload->>'sourcePosition')::bigint;
  enrolled_at bigint := (payload->>'writerPosition')::bigint;
  enrolled_by uuid := (payload->>'writerTransaction')::uuid;
  intent text := payload->>'intent';
  ack text := payload->>'receipt';
  item jsonb := ack::jsonb;
  revision xid8;
BEGIN
  -- The caller validates the complete native response and the exact
  -- retained item again. Require its bytes and the original digest in
  -- both ordered transitions; a sibling's acknowledgement cannot settle this row.
  IF ((payload->>'writerEpoch')::integer=home_epoch AND enrolled_at<=source_at AND (source_at<home_position OR (observe AND source_at=home_position))
      AND intent ~ '^[1-9][0-9]{0,15}:[0-9a-f]{64}$' AND split_part(intent,':',1)=source_at::text
      AND item->>'op'='index' AND item->>'version'=source_at::text
      AND item#>>'{bulk,items,0,index,_id}'=original::text
      AND item#>>'{bulk,items,0,index,_index}'=target
      AND item#>>'{bulk,items,0,index,_version}'=source_at::text
      AND payload#>>'{rank,subjectType}'='schema:Book') IS NOT TRUE THEN
    RAISE EXCEPTION 'Invalid initial Book settlement' USING ERRCODE='PBR01';
  END IF;
  IF observe THEN
    revision := search.subject_birth_observation(home_no,home_epoch,home_position,payload);
    PERFORM search.subject_birth_publication_lock(target);
    IF EXISTS (SELECT FROM search.identity_writer_gate
               WHERE partition_no=0 AND physical_target=target AND publication_fence IS NOT NULL) THEN
      RAISE EXCEPTION 'Subject publication fenced before confirmation' USING ERRCODE='PBR01';
    END IF;
  END IF;
  PERFORM 1 FROM search.identity_writer_gate g
    WHERE (g.partition_no,g.physical_target,g.consumer,g.incarnation,g.owner_epoch,g.write_alias)=
          (home_no,target,payload->>'consumer',allocation,home_epoch,payload->>'alias')
      AND (NOT observe OR g.closed_token IS NULL)
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer gate changed before settlement' USING ERRCODE='PBR01';
  END IF;
  -- A concurrent claim of this very same request cannot invalidate
  -- its original exact positive acknowledgement.
  UPDATE search.identity_writer w SET relay_receipt=ack,relay_rejected_action=NULL
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,original,allocation,home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=(token,enrolled_by,enrolled_at)
      AND (NOT observe OR (
        (w.reservation_origin,w.reservation_position,w.reservation_revision)=
          ((payload#>>'{observation,ids,0}')::uuid,(payload#>>'{observation,position}')::bigint,revision)
        AND w.reserved_at IS NOT NULL AND w.closed_job IS NULL AND w.visible_transaction_id IS NULL
        AND w.settled_transaction_id IS NULL AND w.catalogue_delete_token IS NULL
        AND w.repair_action IS NULL AND w.repair_receipt IS NULL AND w.repair_account IS NULL))
      AND w.dispatch_state='dispatched' AND w.relay_intent=intent AND w.relay_receipt IS NULL
      AND w.source_position IS NULL AND w.repair_locator IS NULL
      AND (w.relay_rejected_action IS NULL OR w.relay_rejected_action::jsonb->>'rejected'='http_request_retry');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer lost its original bulk dispatch' USING ERRCODE='PBR01';
  END IF;
  UPDATE search.identity_writer w SET writer_token=NULL,relay_receipt=NULL,relay_intent=NULL,
    settled_transaction_id=attempt_id,settled_position=home_position,
    visible_transaction_id=attempt_id,visible_position=home_position,visible_as_observation=observe,
    source_position=source_at,dispatch_state='settled'
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,original,allocation,home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=(token,enrolled_by,enrolled_at)
      AND w.dispatch_state='dispatched' AND w.relay_intent=intent AND w.relay_receipt=ack
      AND w.relay_rejected_action IS NULL AND w.source_position IS NULL AND w.repair_locator IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer lost its exact receipt' USING ERRCODE='PBR01';
  END IF;
  -- Registration and settlement must serialize even when no build exists yet.
  IF NOT observe THEN PERFORM search.subject_birth_publication_lock(target); END IF;
  IF EXISTS (SELECT FROM search.type_collection_rank_build b
             WHERE (b.partition_no,b.physical_target,b.incarnation)=(0,target,allocation)
               AND b.phase IN ('backfill','ready')) THEN
    INSERT INTO search.type_collection_rank_dirty AS d
      (partition_no,physical_target,incarnation,subject,owner_epoch,source_position,rank)
    VALUES (home_no,target,allocation,original,home_epoch,source_at,payload->'rank')
    ON CONFLICT (partition_no,physical_target,incarnation,subject) DO UPDATE SET
      owner_epoch=excluded.owner_epoch,source_position=excluded.source_position,rank=excluded.rank
    WHERE (d.owner_epoch,d.source_position)<(excluded.owner_epoch,excluded.source_position);
  END IF;
END $_$;

CREATE OR REPLACE FUNCTION search.subject_birth_settle(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM search.finish_subject_birth(home_no,home_epoch,home_position,attempt_id,payload,false);
END $$;

CREATE FUNCTION search.subject_birth_confirm(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  PERFORM search.finish_subject_birth(home_no,home_epoch,home_position,attempt_id,payload,true);
END $$;

-- migrate:down
-- A positioned-only reader cannot safely interpret live private receipts.
DO $$
BEGIN
  IF EXISTS (SELECT FROM search.identity_writer WHERE visible_as_observation) THEN
    RAISE EXCEPTION 'Rebuild or retire observed Subject writers before downgrading';
  END IF;
END $$;
DROP FUNCTION search.subject_birth_confirm(integer,integer,bigint,uuid,jsonb);

CREATE OR REPLACE FUNCTION search.subject_birth_settle(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE
  target text := payload->>'target';
  original uuid := (payload->>'original')::uuid;
  token uuid := (payload->>'token')::uuid;
  allocation text := payload->>'incarnation';
  source_at bigint := (payload->>'sourcePosition')::bigint;
  enrolled_at bigint := (payload->>'writerPosition')::bigint;
  enrolled_by uuid := (payload->>'writerTransaction')::uuid;
  intent text := payload->>'intent';
  ack text := payload->>'receipt';
  item jsonb := ack::jsonb;
BEGIN
  -- The caller validates the complete native response and the exact
  -- retained item again. Require its bytes and the original digest in
  -- both ordered transitions; a sibling's acknowledgement cannot settle this row.
  IF ((payload->>'writerEpoch')::integer=home_epoch AND enrolled_at<=source_at AND source_at<home_position
      AND intent ~ '^[1-9][0-9]{0,15}:[0-9a-f]{64}$' AND split_part(intent,':',1)=source_at::text
      AND item->>'op'='index' AND item->>'version'=source_at::text
      AND item#>>'{bulk,items,0,index,_id}'=original::text
      AND item#>>'{bulk,items,0,index,_index}'=target
      AND item#>>'{bulk,items,0,index,_version}'=source_at::text
      AND payload#>>'{rank,subjectType}'='schema:Book') IS NOT TRUE THEN
    RAISE EXCEPTION 'Invalid initial Book settlement' USING ERRCODE='PBR01';
  END IF;
  PERFORM 1 FROM search.identity_writer_gate g
    WHERE (g.partition_no,g.physical_target,g.consumer,g.incarnation,g.owner_epoch,g.write_alias)=
          (home_no,target,payload->>'consumer',allocation,home_epoch,payload->>'alias')
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer gate changed before settlement' USING ERRCODE='PBR01';
  END IF;
  -- A concurrent claim of this very same request cannot invalidate
  -- its original exact positive acknowledgement.
  UPDATE search.identity_writer w SET relay_receipt=ack,relay_rejected_action=NULL
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,original,allocation,home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=(token,enrolled_by,enrolled_at)
      AND w.dispatch_state='dispatched' AND w.relay_intent=intent AND w.relay_receipt IS NULL
      AND w.source_position IS NULL AND w.repair_locator IS NULL
      AND (w.relay_rejected_action IS NULL OR w.relay_rejected_action::jsonb->>'rejected'='http_request_retry');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer lost its original bulk dispatch' USING ERRCODE='PBR01';
  END IF;
  UPDATE search.identity_writer w SET writer_token=NULL,relay_receipt=NULL,relay_intent=NULL,
    settled_transaction_id=attempt_id,settled_position=home_position,
    visible_transaction_id=attempt_id,visible_position=home_position,
    source_position=source_at,dispatch_state='settled'
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,original,allocation,home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=(token,enrolled_by,enrolled_at)
      AND w.dispatch_state='dispatched' AND w.relay_intent=intent AND w.relay_receipt=ack
      AND w.relay_rejected_action IS NULL AND w.source_position IS NULL AND w.repair_locator IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer lost its exact receipt' USING ERRCODE='PBR01';
  END IF;
  -- Registration and settlement must serialize even when no build exists yet.
  PERFORM search.subject_birth_publication_lock(target);
  IF EXISTS (SELECT FROM search.type_collection_rank_build b
             WHERE (b.partition_no,b.physical_target,b.incarnation)=(0,target,allocation)
               AND b.phase IN ('backfill','ready')) THEN
    INSERT INTO search.type_collection_rank_dirty AS d
      (partition_no,physical_target,incarnation,subject,owner_epoch,source_position,rank)
    VALUES (home_no,target,allocation,original,home_epoch,source_at,payload->'rank')
    ON CONFLICT (partition_no,physical_target,incarnation,subject) DO UPDATE SET
      owner_epoch=excluded.owner_epoch,source_position=excluded.source_position,rank=excluded.rank
    WHERE (d.owner_epoch,d.source_position)<(excluded.owner_epoch,excluded.source_position);
  END IF;
END $_$;

DROP FUNCTION search.finish_subject_birth(integer,integer,bigint,uuid,jsonb,boolean);

CREATE OR REPLACE TRIGGER public_filter_repair_writer_update_revision
AFTER UPDATE ON search.identity_writer
FOR EACH ROW WHEN (
  OLD.writer_token IS NULL
  OR OLD.physical_target !~ 'subjects-g[1-9][0-9]*$'
  OR (OLD.partition_no,OLD.physical_target,OLD.original_id,OLD.incarnation,OLD.owner_epoch,OLD.closed_job)
    IS DISTINCT FROM (NEW.partition_no,NEW.physical_target,NEW.original_id,NEW.incarnation,NEW.owner_epoch,NEW.closed_job)
  OR (NEW.writer_token IS NULL AND (
    OLD.dispatch_state='dispatched' AND OLD.relay_intent IS NOT NULL AND OLD.relay_receipt IS NOT NULL
    AND NEW.dispatch_state='settled' AND NEW.relay_intent IS NULL AND NEW.relay_receipt IS NULL
    AND ROW(OLD.repair_locator,OLD.repair_action,OLD.repair_receipt,OLD.repair_account) IS NULL
    AND ROW(NEW.repair_locator,NEW.repair_action,NEW.repair_receipt,NEW.repair_account) IS NULL
    AND (OLD.writer_transaction_id,OLD.writer_position)
      IS NOT DISTINCT FROM (NEW.writer_transaction_id,NEW.writer_position)
    AND NEW.source_position>=OLD.writer_position
    AND NEW.visible_transaction_id=NEW.settled_transaction_id
    AND NEW.visible_position=NEW.settled_position
    AND NEW.visible_position>NEW.source_position
  ) IS NOT TRUE)
) EXECUTE FUNCTION search.mark_public_filter_repair_writer();

ALTER TABLE search.identity_writer DROP COLUMN visible_as_observation;
