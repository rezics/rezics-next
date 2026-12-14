-- migrate:up
-- The command owner supplies the active home, transaction and next event
-- position under SERIALIZABLE, and fences the same home after each call.
-- PBR01 aborts the entire attempt. Only enrollment may return to regular
-- admission, before Source, normalization or physical writes have begun.
CREATE FUNCTION search.subject_birth_publication_lock(target text) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Same order as lockWriterPublicationAdmission. The durable witness
  -- detects a newer fence hidden by the snapshot used to wait on the lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended(target,741));
  PERFORM 1 FROM search.generation_publication_lock WHERE physical_target=target FOR SHARE;
  IF NOT FOUND THEN
    INSERT INTO search.generation_publication_lock (physical_target) VALUES (target)
      ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Subject publication witness changed' USING ERRCODE='PBR01';
    END IF;
  END IF;
END $$;

CREATE FUNCTION search.subject_birth_enroll(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  target text := payload->>'target';
  original uuid := (payload->>'original')::uuid;
  token uuid := (payload->>'token')::uuid;
BEGIN
  IF token IS NULL OR original IS NULL OR home_no<>((get_byte(uuid_send(original),10)*256+get_byte(uuid_send(original),11))>>4)
    OR target !~ 'subjects-g[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'Invalid Subject birth enrollment' USING ERRCODE='22023';
  END IF;
  PERFORM search.subject_birth_publication_lock(target);
  IF EXISTS (SELECT FROM search.identity_writer_gate
             WHERE partition_no=0 AND physical_target=target AND publication_fence IS NOT NULL) THEN
    RAISE EXCEPTION 'Subject generation is fenced for publication' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO search.identity_writer_gate AS g
    (partition_no,physical_target,consumer,incarnation,owner_epoch,write_alias,enrollment_generation)
  VALUES (home_no,target,payload->>'consumer',payload->>'incarnation',home_epoch,payload->>'alias',1)
  ON CONFLICT (partition_no,physical_target) DO UPDATE
    SET enrollment_generation=g.enrollment_generation+1
    WHERE (g.consumer,g.incarnation,g.owner_epoch,g.write_alias)=
          (excluded.consumer,excluded.incarnation,excluded.owner_epoch,excluded.write_alias)
      AND g.closed_token IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer gate declined initial enrollment' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO search.identity_writer
    (partition_no,physical_target,original_id,incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position)
  VALUES (home_no,target,original,payload->>'incarnation',home_epoch,token,attempt_id,home_position)
  ON CONFLICT (partition_no,physical_target,original_id) DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject already has a writer' USING ERRCODE='PBR01';
  END IF;
END $$;

CREATE FUNCTION search.subject_birth_dispatch(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  target text := payload->>'target';
  source_at bigint := (payload->>'sourcePosition')::bigint;
  enrolled_at bigint := (payload->>'writerPosition')::bigint;
  intent text := payload->>'intent';
BEGIN
  IF ((payload->>'writerEpoch')::integer=home_epoch AND enrolled_at<=source_at AND source_at<home_position
      AND intent ~ '^[1-9][0-9]{0,15}:[0-9a-f]{64}$' AND split_part(intent,':',1)=source_at::text) IS NOT TRUE THEN
    RAISE EXCEPTION 'Invalid initial Subject dispatch' USING ERRCODE='PBR01';
  END IF;
  PERFORM 1 FROM search.identity_writer_gate g
    WHERE (g.partition_no,g.physical_target,g.consumer,g.incarnation,g.owner_epoch,g.write_alias)=
          (home_no,target,payload->>'consumer',payload->>'incarnation',home_epoch,payload->>'alias')
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer gate changed before dispatch' USING ERRCODE='PBR01';
  END IF;
  UPDATE search.identity_writer w SET dispatch_state='dispatched',relay_intent=intent
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,(payload->>'original')::uuid,payload->>'incarnation',home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=
          ((payload->>'token')::uuid,(payload->>'writerTransaction')::uuid,enrolled_at)
      AND w.dispatch_state='enrolled' AND w.source_position IS NULL AND w.repair_locator IS NULL
      AND w.relay_intent IS NULL AND w.relay_receipt IS NULL AND w.relay_rejected_action IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject writer was revoked before dispatch' USING ERRCODE='PBR01';
  END IF;
END $$;

CREATE FUNCTION search.subject_birth_settle(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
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
END $$;

-- migrate:down
DROP FUNCTION search.subject_birth_settle(integer,integer,bigint,uuid,jsonb);
DROP FUNCTION search.subject_birth_dispatch(integer,integer,bigint,uuid,jsonb);
DROP FUNCTION search.subject_birth_enroll(integer,integer,bigint,uuid,jsonb);
DROP FUNCTION search.subject_birth_publication_lock(text);
