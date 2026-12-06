-- migrate:up

CREATE FUNCTION semantic.assert_record_purge_source_unheld(r integer, p_kind text, p_owner uuid, p_record uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
 IF EXISTS(SELECT FROM semantic.record_purge_hold h WHERE h.route=r AND h.kind=p_kind
   AND h.owner_id=p_owner AND (p_record IS NULL OR h.record_id=p_record) AND NOT h.released LIMIT 1) THEN
  RAISE EXCEPTION 'record_purge_receiving_hold_outstanding' USING ERRCODE='55P03';
 END IF;
END; $$;

CREATE FUNCTION semantic.canonical_subject_name_from_heads(r integer, id uuid) RETURNS text
    LANGUAGE sql STABLE
    AS $$
    SELECT f.body #>> '{}' FROM semantic.term_head h
    CROSS JOIN LATERAL (
      -- Each active head points at one slot with at most 33 log entries.
      SELECT fact.body,fact.language,fact.log_seq FROM semantic.fact
      WHERE fact.route=h.route AND fact.subject_id=h.subject_id AND fact.slot_id=h.slot_id
        AND fact.log_seq>=h.first_seq AND fact.operation='assert' AND fact.kind='label'
        AND jsonb_typeof(fact.body)='string'
      ORDER BY fact.language COLLATE "C",fact.log_seq DESC LIMIT 1
    ) f WHERE h.route=r AND h.subject_id=id AND h.active
    ORDER BY f.language COLLATE "C",h.slot_id DESC,f.log_seq DESC LIMIT 1
$$;

CREATE FUNCTION semantic.close_seeded_book_canonical_name(r integer, id uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE birth_name text; birth_xid xid:=pg_current_xact_id()::xid;
BEGIN
  -- The transaction-local branch hint is not authority. Match the fresh
  -- native holder, its exact create revision and the original Source fence.
  SELECT s.canonical_name INTO birth_name
  FROM semantic.subject s JOIN semantic.revision rev
    ON (rev.route,rev.subject_id,rev.revision)=(s.route,s.subject_id,1)
  JOIN semantic.erasure_source_commit c
    ON (c.partition_no,c.transaction_id)=(s.route/16,s.recorded_transaction_id)
  WHERE (s.route,s.subject_id)=(r,id) AND s.type='schema:Book' AND s.xmin=birth_xid
    AND rev.kind='create' AND rev.recorded_transaction_id=s.recorded_transaction_id AND rev.xmin=birth_xid
    AND c.xmin=birth_xid AND s.recorded_transaction_id::text=current_setting('semantic.erasure_native_transaction',true);
  IF NOT FOUND OR birth_name IS NULL OR birth_name IS DISTINCT FROM semantic.canonical_subject_name_from_heads(r,id) THEN
    RETURN false;
  END IF;

  -- The same transaction already owns the inserted heap row and its deferred
  -- Source capture. The native purge receiver check still applies at the fact.
  PERFORM semantic.assert_record_purge_source_unheld(r,'contribution',id,NULL);
  PERFORM set_config('semantic.canonical_book_birth','',true);
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.record_purge_source_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v_kind text; v_owner uuid; id uuid; item jsonb;
BEGIN
 item:=CASE WHEN TG_OP='INSERT' THEN to_jsonb(NEW) ELSE to_jsonb(OLD) END;
 r:=(item->>'route')::integer;
 IF TG_TABLE_NAME IN ('context','context_extension','context_extension_activation') THEN v_kind:='context';v_owner:=(item->>'context_id')::uuid;id:=v_owner;
 ELSIF TG_TABLE_NAME='zone' THEN v_kind:='zone';v_owner:=(item->>'zone_id')::uuid;id:=v_owner;
 ELSE v_kind:='contribution';v_owner:=(item->>'subject_id')::uuid;id:=(item->>'candidate_id')::uuid;
 END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME IN ('context_extension','context_extension_activation') THEN
  PERFORM 1 FROM semantic.context WHERE route=r AND context_id=v_owner FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.record_purge_writer WHERE route=r AND kind='context'
    AND resource_id=v_owner AND sealed_cut IS NOT NULL) THEN RAISE EXCEPTION 'record_purge_source_inventory_sealed'; END IF;
 ELSIF TG_TABLE_NAME='hidden_candidate' THEN
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=v_owner FOR UPDATE;
  PERFORM 1 FROM semantic.record_lifecycle WHERE route=r AND subject_id=v_owner AND candidate_id=id FOR UPDATE;
 END IF;
 PERFORM semantic.assert_record_purge_source_unheld(r,v_kind,v_owner,id);
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.refresh_canonical_subject_name(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Read the heads after any concurrent writer of this Subject finishes.
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=id FOR NO KEY UPDATE;
  UPDATE semantic.subject SET canonical_name=semantic.canonical_subject_name_from_heads(r,id)
    WHERE route=r AND subject_id=id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    IF TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id) THEN
      extra:=owner.changes;
    ELSE
      PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
      extra:=owner.changes-1;
    END IF;
    CONTINUE WHEN extra=0;
    -- Each label still advances the native witnesses. The holder and purge
    -- boundary and deferred Source capture have already been established.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
      WHERE partition_no=owner.route/16;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's Subject write.
  END LOOP;
  RETURN NULL;
END;
$$;

-- migrate:down

CREATE OR REPLACE FUNCTION semantic.record_purge_source_gate() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE r integer; v_kind text; v_owner uuid; id uuid; item jsonb;
BEGIN
 item:=CASE WHEN TG_OP='INSERT' THEN to_jsonb(NEW) ELSE to_jsonb(OLD) END;
 r:=(item->>'route')::integer;
 IF TG_TABLE_NAME IN ('context','context_extension','context_extension_activation') THEN v_kind:='context';v_owner:=(item->>'context_id')::uuid;id:=v_owner;
 ELSIF TG_TABLE_NAME='zone' THEN v_kind:='zone';v_owner:=(item->>'zone_id')::uuid;id:=v_owner;
 ELSE v_kind:='contribution';v_owner:=(item->>'subject_id')::uuid;id:=(item->>'candidate_id')::uuid;
 END IF;
 IF TG_OP='UPDATE' AND to_jsonb(NEW)=to_jsonb(OLD) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME IN ('context_extension','context_extension_activation') THEN
  PERFORM 1 FROM semantic.context WHERE route=r AND context_id=v_owner FOR UPDATE;
  IF EXISTS(SELECT 1 FROM semantic.record_purge_writer WHERE route=r AND kind='context'
    AND resource_id=v_owner AND sealed_cut IS NOT NULL) THEN RAISE EXCEPTION 'record_purge_source_inventory_sealed'; END IF;
 ELSIF TG_TABLE_NAME='hidden_candidate' THEN
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=v_owner FOR UPDATE;
  PERFORM 1 FROM semantic.record_lifecycle WHERE route=r AND subject_id=v_owner AND candidate_id=id FOR UPDATE;
 END IF;
 IF EXISTS(SELECT 1 FROM semantic.record_purge_hold h WHERE h.route=r AND h.kind=v_kind
   AND h.owner_id=v_owner AND (id IS NULL OR h.record_id=id) AND NOT h.released LIMIT 1) THEN
  RAISE EXCEPTION 'record_purge_receiving_hold_outstanding' USING ERRCODE='55P03';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.refresh_canonical_subject_name(r integer, id uuid) RETURNS void
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Read the heads after any concurrent writer of this Subject finishes.
  PERFORM 1 FROM semantic.subject WHERE route=r AND subject_id=id FOR NO KEY UPDATE;
  UPDATE semantic.subject SET canonical_name=(
    SELECT f.body #>> '{}' FROM semantic.term_head h
    CROSS JOIN LATERAL (
      -- Each active head points at one slot with at most 33 log entries.
      SELECT fact.body,fact.language,fact.log_seq FROM semantic.fact
      WHERE fact.route=h.route AND fact.subject_id=h.subject_id AND fact.slot_id=h.slot_id
        AND fact.log_seq>=h.first_seq AND fact.operation='assert' AND fact.kind='label'
        AND jsonb_typeof(fact.body)='string'
      ORDER BY fact.language COLLATE "C",fact.log_seq DESC LIMIT 1
    ) f WHERE h.route=r AND h.subject_id=id AND h.active
    ORDER BY f.language COLLATE "C",h.slot_id DESC,f.log_seq DESC LIMIT 1
  ) WHERE route=r AND subject_id=id;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
    extra:=owner.changes-1;
    CONTINUE WHEN extra=0;
    -- The first update has taken the live holder and purge guards and queued
    -- erasure capture. The remaining same-image updates only repeated signals.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
      WHERE partition_no=owner.route/16;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's first update.
  END LOOP;
  RETURN NULL;
END;
$$;

DROP FUNCTION semantic.close_seeded_book_canonical_name(integer,uuid);
DROP FUNCTION semantic.canonical_subject_name_from_heads(integer,uuid);
DROP FUNCTION semantic.assert_record_purge_source_unheld(integer,text,uuid,uuid);
