-- migrate:up
-- Install the exact observation with the new holder. A separate UPDATE can
-- take a relation SIREAD on a small table and abort an unrelated reservation.
-- The two existing entry points select the mode. Payload fields cannot switch it.
CREATE FUNCTION search.subject_birth_open(home_no integer, home_epoch integer, home_position bigint,
                                         attempt_id uuid, payload jsonb, reserve boolean)
RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  observed xid8 := CASE WHEN reserve THEN search.subject_birth_observation(home_no,home_epoch,home_position,payload) END;
  inserted record;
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
    (partition_no,physical_target,original_id,incarnation,owner_epoch,writer_token,writer_transaction_id,writer_position,
     reservation_origin,reservation_position,reservation_revision,reserved_at)
  VALUES (home_no,target,original,payload->>'incarnation',home_epoch,token,attempt_id,home_position,
          CASE WHEN reserve THEN (payload#>>'{observation,ids,0}')::uuid END,
          CASE WHEN reserve THEN (payload#>>'{observation,position}')::bigint END,
          observed,CASE WHEN reserve THEN statement_timestamp() END)
  ON CONFLICT (partition_no,physical_target,original_id) DO NOTHING
  RETURNING partition_no,physical_target,original_id,writer_token,writer_transaction_id INTO inserted;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subject already has a writer' USING ERRCODE='PBR01';
  END IF;
  IF reserve AND (inserted.partition_no,inserted.physical_target,inserted.original_id,
                  inserted.writer_token,inserted.writer_transaction_id)
                 IS DISTINCT FROM (home_no,target,original,token,attempt_id) THEN
    RAISE EXCEPTION 'Subject reservation failed' USING ERRCODE='PBR01';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION search.subject_birth_enroll(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM search.subject_birth_open(home_no,home_epoch,home_position,attempt_id,payload,false);
END $$;

CREATE OR REPLACE FUNCTION search.subject_birth_reserve(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  PERFORM search.subject_birth_open(home_no,home_epoch,home_position,attempt_id,payload,true);
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION search.subject_birth_enroll(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb) RETURNS void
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

CREATE OR REPLACE FUNCTION search.subject_birth_reserve(home_no integer, home_epoch integer, home_position bigint, attempt_id uuid, payload jsonb)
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

DROP FUNCTION search.subject_birth_open(integer,integer,bigint,uuid,jsonb,boolean);
