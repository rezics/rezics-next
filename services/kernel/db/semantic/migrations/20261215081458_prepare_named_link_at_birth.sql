-- migrate:up
-- The terminal original already proved the receipt, actor, operator, source
-- set, identity mapping, revision and fact images. It must belong to this
-- writer, not merely have the same address as an earlier transaction.
CREATE FUNCTION semantic.birth_holder_origin(home_no integer, native_id uuid)
RETURNS TABLE (source_route integer, holder uuid, epoch integer, original_position bigint,
               event_id uuid, prop text, statement_key uuid, slot uuid, target uuid, source_order text)
LANGUAGE sql STABLE STRICT AS $$
  WITH original AS MATERIALIZED (
    SELECT o.subject_id AS subject, o.position, d.original_epoch AS epoch, o.images,
           get_byte(uuid_send(o.subject_id),10)*256+get_byte(uuid_send(o.subject_id),11) AS route
    FROM semantic.erasure_original o
    JOIN semantic.erasure_delivery d ON (d.partition_no,d.source_position)=(o.partition_no,o.position)
    WHERE (o.partition_no,o.transaction_id)=(home_no,native_id)
      AND o.xmin=pg_current_xact_id()::xid AND d.xmin=o.xmin AND d.complete
      AND d.original_transaction_id=o.transaction_id AND o.terminal=o.subject_id
      AND EXISTS (SELECT FROM core.partition p
        WHERE (p.partition_no,p.epoch,p.position)=(home_no,d.original_epoch,o.position)
          AND p.write_state='active' AND p.moved_to IS NULL AND p.xmin=o.xmin)
  ), expected AS MATERIALIZED (
    SELECT o.*, b.id AS birth, e.data->'changes'->0 AS edge, p.data->'deltas'->0 AS delta
    FROM original o
    JOIN core.outbox b ON (b.partition_no,b.position,b.event_seq)=(home_no,o.position,0)
    JOIN core.outbox e ON (e.partition_no,e.position,e.event_seq)=(home_no,o.position,1)
    JOIN core.outbox p ON (p.partition_no,p.position,p.event_seq)=(home_no,o.position,2)
    WHERE (b.epoch,e.epoch,p.epoch)=(o.epoch,o.epoch,o.epoch)
      AND (b.event_count,e.event_count,p.event_count)=(3,3,3)
      AND (b.payload_state,e.payload_state,p.payload_state)=('present','present','present')
      AND b.xmin=pg_current_xact_id()::xid AND e.xmin=b.xmin AND p.xmin=b.xmin
      AND (b.subject,e.subject,p.subject)=(o.subject::text,o.subject::text,o.subject::text)
      AND b.type='com.rezics.subject.created.v1' AND b.data->>'id'=b.subject
      AND e.type='com.rezics.semantic.links.changed.v1' AND e.data->>'subject'=b.subject
      AND e.data @> '{"revision":1,"security_revision":0}' AND NOT e.data ? 'context_repair'
      AND jsonb_array_length(e.data->'changes')=1
      AND p.type='com.rezics.semantic.subject_page.dependencies_changed.v1'
      AND jsonb_array_length(p.data->'deltas')=1
  )
  SELECT o.route, o.subject, o.epoch, o.position, o.birth, f.property,
         f.statement_id, f.slot_id, (o.edge->>'target')::uuid, o.edge->>'order_key'
  FROM expected o
  JOIN semantic.subject s ON (s.route,s.subject_id)=(o.route,o.subject)
  JOIN semantic.fact f ON (f.route,f.subject_id,f.slot_id,f.log_seq)=(o.route,o.subject,(o.edge->>'slot_id')::uuid,1)
  WHERE o.route/16=home_no AND s.type='schema:Book' AND s.visibility='visible'
    AND s.security_revision=0 AND NOT s.projection_pending
    AND s.recorded_transaction_id=native_id AND f.recorded_transaction_id=native_id
    AND f.operation='assert' AND f.relation AND f.release IS NOT NULL
    AND f.statement_id::text=o.edge->>'statement' AND f.property=o.edge->>'property'
    AND f.body#>>'{value,content}'=o.edge->>'target'
    AND (get_byte(uuid_send((o.edge->>'target')::uuid),10)*256+
         get_byte(uuid_send((o.edge->>'target')::uuid),11))/16<>home_no
    AND EXISTS (SELECT FROM unnest(o.images) i WHERE (i.store,i.record_key,i.candidate_id)=('fact',f.erasure_key,f.statement_id))
    AND o.edge @> '{"present":true,"project_outbound":true,"relation":true,"value":"value","external":null,"outbound_order":"name","source_type":"schema:Book","filter_value":"00000000-0000-0000-0000-000000000000"}'
    AND NOT o.edge ? 'context_id' AND NOT coalesce((o.edge->>'suppressed')::boolean,false)
    AND coalesce(o.edge->>'source_key_revision','1')='1' AND o.edge->>'order_key' IS NOT NULL
    AND o.delta @> '{"present":true,"sourceVersion":"1","component":{"kind":"relation"},"owner":{"kind":"subject"},"time":{"evidence":"known"}}'
    AND o.delta->>'changeId'=native_id::text AND o.delta#>>'{subject,id}'=o.subject::text
    AND o.delta#>>'{component,key}'=f.statement_id::text AND o.delta#>>'{owner,key}'=o.edge->>'target'
    AND o.delta#>>'{time,effectiveAt}' IS NOT NULL
    AND NOT EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id,c.candidate_id)=(o.route,o.subject,f.statement_id))
    AND EXISTS (SELECT FROM semantic.identity_epoch_group g
                LEFT JOIN semantic.identity_epoch_prearm_bridge b
                  ON (b.partition_no,b.generation)=(g.partition_no,g.generation)
                WHERE (g.partition_no,g.terminal)=(home_no,o.subject)
                  AND g.ready AND g.pending_job IS NULL AND b.job_id IS NULL)
$$;

-- A physical member only. There is no consumer lock, acknowledgement,
-- advance or extra Source position. A busy copy gate keeps normal delivery.
CREATE FUNCTION semantic.prepare_birth_holder(home_no integer, native_id uuid, wanted uuid, target_id uuid,
                                              target_order text, target_kind text) RETURNS boolean
LANGUAGE plpgsql STRICT AS $$
DECLARE
  item record;
  attempt uuid:=gen_random_uuid();
  nil uuid:='00000000-0000-0000-0000-000000000000';
  installed bigint;
  receipt_row tid;
BEGIN
  IF native_id::text IS DISTINCT FROM current_setting('semantic.erasure_native_transaction',true)
    OR EXISTS (SELECT FROM semantic.erasure_source_seal
               WHERE partition_no=home_no AND account_id='00000000-0000-8000-8000-000000000001')
    THEN RETURN false; END IF;
  SELECT * INTO item FROM semantic.birth_holder_origin(home_no,native_id);
  IF NOT FOUND OR item.holder<>wanted OR item.target<>target_id THEN RETURN false; END IF;
  BEGIN
    IF NOT semantic.relation_source_copy_allowed(wanted,item.statement_key) THEN RETURN false; END IF;
  EXCEPTION WHEN lock_not_available THEN RETURN false;
  END;

  -- Native constraints have already run. Keep both copy checks live
  -- through COMMIT, including a late inherited role or a newly closed seal.
  SET CONSTRAINTS semantic.outbound_link_erasure_capture, semantic.confirm_initial_holder DEFERRED;
  INSERT INTO semantic.outbound_link (
    route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
    relation,source_type,source_order_key,outbound_order,source_revision,source_key_revision,
    target_type,value,present,recorded_transaction_id
  ) VALUES (
    item.source_route,item.holder,item.prop,nil,target_order,item.target,item.statement_key,item.slot,
    true,'schema:Book',item.source_order,'name',1,1,target_kind,'value',true,attempt
  ) RETURNING erasure_key INTO installed;
  INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
    VALUES (item.source_route,item.holder,item.prop,nil,1);
  INSERT INTO semantic.ordinary_link_delivery (
    partition_no,origin_epoch,origin_position,envelope_id,page_key,receiver_partition,receiver_epoch,
    receiver_transaction_id,holder_original_v1,holder_through,holder_key
  ) VALUES (
    home_no,item.epoch,item.original_position,item.event_id,'out:'||item.source_route||':0',
    home_no,item.epoch,attempt,native_id,item.original_position,installed
  ) RETURNING ctid INTO STRICT receipt_row;
  -- One original and one outbound page in this transaction. The receipt
  -- cannot be updated. Keep the address only until the deferred checks.
  PERFORM set_config('semantic.birth_receipt_row',receipt_row::text,true);
  RETURN true;
END $$;

-- A nearly empty receipt table is attractive to a sequential scan. At
-- serializable isolation that scan can see other in-flight installations.
-- Limit the plan preference to this one physical lookup. The caller still
-- checks the entire logical identity and independent authenticated origin.
CREATE FUNCTION semantic.birth_link_receipt(receipt_row tid)
RETURNS SETOF semantic.ordinary_link_delivery
LANGUAGE sql STABLE STRICT ROWS 1 SET enable_seqscan TO off AS $$
  SELECT d.* FROM semantic.ordinary_link_delivery d
  WHERE d.ctid=receipt_row AND d.xmin=pg_current_xact_id()::xid
$$;

CREATE OR REPLACE FUNCTION semantic.capture_outbound_link_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 -- Only a physical row of this exact authenticated birth can take the
 -- existing system-actor disposition. Its separate copy receipt still
 -- has to pass the deferred no-role, no-basis and system seal checks.
 IF TG_OP='INSERT' AND NEW.relation AND NEW.present AND NOT NEW.suppressed
    AND NEW.context_id='00000000-0000-8000-8000-000000000000'
    AND NEW.filter_value='00000000-0000-0000-0000-000000000000'
    AND NEW.source_type='schema:Book' AND NEW.outbound_order='name'
    AND (NEW.source_revision,NEW.source_security_revision,NEW.source_key_revision,NEW.target_revision)=(1,0,1,0)
    AND NEW.value='value' AND NEW.external IS NULL
    AND NEW.recorded_transaction_id<>nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid
    AND EXISTS (
      SELECT FROM semantic.birth_holder_origin(NEW.route/16,
          nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid) o
      JOIN semantic.birth_link_receipt(nullif(current_setting('semantic.birth_receipt_row',true),'')::tid) d
        ON (d.partition_no,d.origin_epoch,d.origin_position,d.page_key)=
        (NEW.route/16,o.epoch,o.original_position,'out:'||NEW.route||':0')
      WHERE (o.source_route,o.holder,o.prop,o.statement_key,o.slot,o.target,o.source_order)=
        (NEW.route,NEW.subject_id,NEW.property,NEW.statement_id,NEW.slot_id,NEW.target_subject_id,NEW.source_order_key)
        AND d.receiver_position IS NULL
        AND (d.receiver_transaction_id,d.envelope_id,d.holder_through,d.holder_key)=
            (NEW.recorded_transaction_id,o.event_id,o.original_position,NEW.erasure_key)
        AND d.holder_original_v1::text=current_setting('semantic.erasure_native_transaction',true)
    ) AND semantic.relation_source_copy_allowed(NEW.subject_id,NEW.statement_id)
 THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'outbound_link',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.confirm_initial_holder() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  home_no integer := NEW.partition_no;
  attempt_id uuid := NEW.receiver_transaction_id;
BEGIN
  IF NOT EXISTS (
      SELECT FROM core.outbox e
      JOIN semantic.outbound_link l ON l.route=split_part(NEW.page_key,':',2)::integer AND l.subject_id::text=e.subject
      WHERE (e.partition_no,e.epoch,e.position,e.event_seq,e.id) =
            (home_no,NEW.origin_epoch,NEW.origin_position,0,NEW.envelope_id)
        AND l.route/16=home_no AND l.recorded_transaction_id=attempt_id AND l.erasure_key=NEW.holder_key
        AND l.present AND l.relation AND l.source_revision=1 AND l.source_security_revision=0
        AND l.xmin=pg_current_xact_id()::xid
    ) OR (nullif(current_setting('semantic.erasure_native_transaction',true),'') IS NOT NULL AND (
      NEW.holder_original_v1::text IS DISTINCT FROM current_setting('semantic.erasure_native_transaction',true)
      OR NEW.ctid IS DISTINCT FROM nullif(current_setting('semantic.birth_receipt_row',true),'')::tid
      OR NEW.holder_through<>NEW.origin_position
      OR NOT EXISTS (SELECT FROM semantic.erasure_original o
        WHERE (o.partition_no,o.transaction_id,o.position)=(home_no,NEW.holder_original_v1,NEW.origin_position)
          AND o.xmin=pg_current_xact_id()::xid)
    ))
    OR EXISTS (SELECT FROM semantic.erasure_source_commit WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM editorial.write_basis WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_copy_role WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
    OR EXISTS (SELECT FROM semantic.erasure_locator WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
  THEN RAISE EXCEPTION 'Unproven private holder' USING ERRCODE='23514'; END IF;
  -- Keep the same system actor seal as the ordinary holder. It creates no locator.
  PERFORM semantic.record_erasure_locator(home_no,'00000000-0000-8000-8000-000000000001',
    'actor','outbound_link',NEW.holder_key,attempt_id,NULL);
  RETURN NEW;
END $$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.confirm_initial_holder() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  home_no integer := NEW.partition_no;
  attempt_id uuid := NEW.receiver_transaction_id;
BEGIN
  IF NOT EXISTS (
      SELECT FROM core.outbox e
      JOIN semantic.outbound_link l ON l.route=split_part(NEW.page_key,':',2)::integer AND l.subject_id::text=e.subject
      WHERE (e.partition_no,e.epoch,e.position,e.event_seq,e.id) =
            (home_no,NEW.origin_epoch,NEW.origin_position,0,NEW.envelope_id)
        AND l.route/16=home_no AND l.recorded_transaction_id=attempt_id AND l.erasure_key=NEW.holder_key
        AND l.present AND l.relation AND l.source_revision=1 AND l.source_security_revision=0
        AND l.xmin=pg_current_xact_id()::xid
    ) OR nullif(current_setting('semantic.erasure_native_transaction',true),'') IS NOT NULL
    OR EXISTS (SELECT FROM semantic.erasure_source_commit WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM editorial.write_basis WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE (partition_no,transaction_id)=(home_no,attempt_id))
    OR EXISTS (SELECT FROM semantic.erasure_copy_role WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
    OR EXISTS (SELECT FROM semantic.erasure_locator WHERE (partition_no,store,record_key)=(home_no,'outbound_link',NEW.holder_key))
  THEN RAISE EXCEPTION 'Unproven private holder' USING ERRCODE='23514'; END IF;
  -- Keep the same system actor seal as the ordinary holder. It creates no locator.
  PERFORM semantic.record_erasure_locator(home_no,'00000000-0000-8000-8000-000000000001',
    'actor','outbound_link',NEW.holder_key,attempt_id,NULL);
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION semantic.capture_outbound_link_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE native_tx uuid;
BEGIN
 IF current_setting('semantic.erasure_cleanup',true)='on' THEN RETURN NEW; END IF;
 native_tx:=NEW.recorded_transaction_id;
 PERFORM semantic.capture_erasure_roles(NEW.route/16,'outbound_link',NEW.erasure_key,native_tx);

 RETURN NEW;
END; $$;

DROP FUNCTION semantic.birth_link_receipt(tid);
DROP FUNCTION semantic.prepare_birth_holder(integer,uuid,uuid,uuid,text,text);
DROP FUNCTION semantic.birth_holder_origin(integer,uuid);
