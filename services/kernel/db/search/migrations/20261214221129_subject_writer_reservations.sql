-- migrate:up
-- A reservation has its own transaction and token. Its writer_position is
-- the observed home cut, never a command receipt or an appended position.
ALTER TABLE search.identity_writer
  ADD COLUMN reservation_origin uuid,
  ADD COLUMN reservation_position bigint,
  ADD COLUMN reservation_revision xid8,
  ADD COLUMN reserved_at timestamptz,
  ADD CONSTRAINT identity_writer_reservation CHECK (
    (reservation_origin IS NULL AND reservation_position IS NULL AND reservation_revision IS NULL AND reserved_at IS NULL)
    OR (reservation_origin IS NOT NULL AND reservation_position IS NOT NULL AND reservation_revision IS NOT NULL
        AND reserved_at IS NOT NULL AND writer_position IS NOT NULL AND reservation_position BETWEEN 1 AND writer_position)
  );

-- Re-read the actual validated envelope at the still-pending consumer cut.
-- The receipt-free path accepts exactly one created original. A missing slot,
-- minimization, checkpoint movement or reset cannot authorize a delayed call.
CREATE FUNCTION search.subject_birth_observation(home_no integer, home_epoch integer, home_position bigint, payload jsonb)
RETURNS xid8 LANGUAGE plpgsql AS $$
DECLARE
  origin bigint := (payload#>>'{observation,position}')::bigint;
  ids jsonb := payload#>'{observation,ids}';
  revision xid8;
  slot record;
  seen integer := 0;
BEGIN
  IF ((payload#>>'{observation,epoch}')::integer=home_epoch AND origin BETWEEN 1 AND home_position
      AND jsonb_array_length(ids) BETWEEN 1 AND 16) IS NOT TRUE THEN
    RAISE EXCEPTION 'Invalid Subject observation' USING ERRCODE='PBR01';
  END IF;
  SELECT r.revision INTO revision
  FROM core.consumer_checkpoint c CROSS JOIN core.relay_checkpoint_reset r
  WHERE r.singleton AND c.partition_no=home_no AND c.consumer=payload->>'consumer'
    AND c.position=origin-1 AND (c.epoch=home_epoch OR (c.epoch IS NULL AND origin=1))
  FOR SHARE OF c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject consumer no longer at observed birth' USING ERRCODE='PBR01';
  END IF;
  FOR slot IN
    SELECT e.event_seq,e.event_count,e.id,e.type,e.data,e.subject,e.payload_state
    FROM core.outbox e
    WHERE (e.partition_no,e.epoch,e.position)=(home_no,home_epoch,origin)
    ORDER BY e.event_seq LIMIT 17 FOR SHARE
  LOOP
    IF (slot.event_seq=seen AND slot.event_count=jsonb_array_length(ids)
        AND slot.id::text=ids->>seen AND slot.payload_state='present'
        AND CASE WHEN seen=0 THEN
          slot.type='com.rezics.subject.created.v1' AND slot.subject=payload->>'original'
          AND slot.data=jsonb_build_object('id',slot.subject)
        ELSE slot.type<>'com.rezics.subject.created.v1' END) IS NOT TRUE THEN
      RAISE EXCEPTION 'Changed Subject birth envelope' USING ERRCODE='PBR01';
    END IF;
    seen := seen+1;
  END LOOP;
  IF seen<>jsonb_array_length(ids) THEN
    RAISE EXCEPTION 'Missing Subject birth slot' USING ERRCODE='PBR01';
  END IF;
  RETURN revision;
END $$;

CREATE FUNCTION search.subject_birth_reserve(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  observed xid8;
BEGIN
  observed := search.subject_birth_observation(home_no,home_epoch,home_position,payload);
  -- The identical publication fence, home gate, generation and first absence
  -- checks run before the new locator can become visible. No Source yet.
  PERFORM search.subject_birth_enroll(home_no,home_epoch,home_position,attempt_id,payload);
  UPDATE search.identity_writer w SET
    reservation_origin=(payload#>>'{observation,ids,0}')::uuid,
    reservation_position=(payload#>>'{observation,position}')::bigint,
    reservation_revision=observed,reserved_at=statement_timestamp()
  WHERE (w.partition_no,w.physical_target,w.original_id)=(home_no,payload->>'target',(payload->>'original')::uuid)
    AND w.writer_transaction_id=attempt_id AND w.writer_token=(payload->>'token')::uuid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject reservation failed' USING ERRCODE='PBR01';
  END IF;
END $$;

CREATE FUNCTION search.subject_birth_launch(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  target text := payload->>'target';
  source_at bigint := (payload->>'sourcePosition')::bigint;
  enrolled_at bigint := (payload->>'writerPosition')::bigint;
  intent text := payload->>'intent';
  observed xid8;
BEGIN
  IF ((payload->>'writerEpoch')::integer=home_epoch AND source_at BETWEEN enrolled_at AND home_position
      AND intent ~ '^[1-9][0-9]{0,15}:[0-9a-f]{64}$' AND split_part(intent,':',1)=source_at::text) IS NOT TRUE THEN
    RAISE EXCEPTION 'Invalid reserved Subject dispatch' USING ERRCODE='PBR01';
  END IF;
  observed := search.subject_birth_observation(home_no,home_epoch,home_position,payload);
  PERFORM search.subject_birth_publication_lock(target);
  IF EXISTS (SELECT FROM search.identity_writer_gate
             WHERE partition_no=0 AND physical_target=target AND publication_fence IS NOT NULL) THEN
    RAISE EXCEPTION 'Subject publication fenced during reservation' USING ERRCODE='PBR01';
  END IF;
  PERFORM 1 FROM search.identity_writer_gate g
    WHERE (g.partition_no,g.physical_target,g.consumer,g.incarnation,g.owner_epoch,g.write_alias)=
          (home_no,target,payload->>'consumer',payload->>'incarnation',home_epoch,payload->>'alias')
      AND g.closed_token IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject reservation gate changed' USING ERRCODE='PBR01';
  END IF;
  UPDATE search.identity_writer w SET dispatch_state='dispatched',relay_intent=intent
    WHERE (w.partition_no,w.physical_target,w.original_id,w.incarnation,w.owner_epoch)=
          (home_no,target,(payload->>'original')::uuid,payload->>'incarnation',home_epoch)
      AND (w.writer_token,w.writer_transaction_id,w.writer_position)=
          ((payload->>'token')::uuid,(payload->>'writerTransaction')::uuid,enrolled_at)
      AND (w.reservation_origin,w.reservation_position,w.reservation_revision)=
          ((payload#>>'{observation,ids,0}')::uuid,(payload#>>'{observation,position}')::bigint,observed)
      AND w.dispatch_state='enrolled' AND w.source_position IS NULL AND w.repair_locator IS NULL
      AND w.closed_job IS NULL AND w.relay_intent IS NULL AND w.relay_receipt IS NULL AND w.relay_rejected_action IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject reservation no longer current' USING ERRCODE='PBR01';
  END IF;
END $$;

-- migrate:down
-- A downgrade must never reinterpret an observed cut as an enrollment event.
DO $$ BEGIN
  IF EXISTS (SELECT FROM search.identity_writer WHERE reservation_origin IS NOT NULL) THEN
    RAISE EXCEPTION 'Subject reservations remain installed';
  END IF;
END $$;
DROP FUNCTION search.subject_birth_launch(integer,integer,bigint,uuid,jsonb);
DROP FUNCTION search.subject_birth_reserve(integer,integer,bigint,uuid,jsonb);
DROP FUNCTION search.subject_birth_observation(integer,integer,bigint,jsonb);
ALTER TABLE search.identity_writer
  DROP COLUMN reservation_origin, DROP COLUMN reservation_position,
  DROP COLUMN reservation_revision, DROP COLUMN reserved_at;
