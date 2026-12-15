-- migrate:up
-- The private copy is a receipt at a real observed cut. It neither owns
-- another native position nor inherits the author of the original.
ALTER TABLE semantic.ordinary_link_delivery
  ALTER COLUMN receiver_position DROP NOT NULL,
  ADD COLUMN holder_original_v1 uuid,
  ADD COLUMN holder_through bigint,
  ADD COLUMN holder_key bigint,
  ADD CONSTRAINT ordinary_link_delivery_kind CHECK (
    (receiver_position IS NOT NULL AND holder_original_v1 IS NULL AND holder_through IS NULL AND holder_key IS NULL)
    OR (receiver_position IS NULL AND holder_original_v1 IS NOT NULL AND holder_through IS NOT NULL AND holder_key IS NOT NULL
        AND receiver_partition=partition_no AND receiver_epoch=origin_epoch AND holder_through>=origin_position
        AND receiver_transaction_id<>holder_original_v1 AND page_key ~ '^out:[0-9]+:0$')
  );

CREATE FUNCTION semantic.install_initial_holder(home_no integer, home_epoch integer, through_at bigint, attempt_id uuid, payload jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  at_position bigint := (payload->>'position')::bigint;
  events jsonb := payload->'events';
  birth uuid := (events#>>'{0,id}')::uuid;
  holder uuid := (events#>>'{0,data,id}')::uuid;
  holder_route integer := get_byte(uuid_send(holder),10)*256+get_byte(uuid_send(holder),11);
  changes jsonb := events#>'{1,data}';
  edge jsonb := changes#>'{changes,0}';
  target_key uuid := (edge->>'target')::uuid;
  slot uuid := (edge->>'slot_id')::uuid;
  statement_key uuid := (edge->>'statement')::uuid;
  prop text := edge->>'property';
  delta jsonb := events#>'{2,data,deltas,0}';
  native_birth uuid := (delta->>'changeId')::uuid;
  nil uuid := '00000000-0000-0000-0000-000000000000';
  installed bigint;
BEGIN
  IF ((payload->>'epoch')::integer=home_epoch AND at_position<=through_at AND holder_route/16=home_no
      AND jsonb_array_length(events)=3 AND events#>>'{0,type}'='com.rezics.subject.created.v1'
      AND events#>>'{1,type}'='com.rezics.semantic.links.changed.v1'
      AND events#>>'{2,type}'='com.rezics.semantic.subject_page.dependencies_changed.v1'
      AND changes->>'subject'=holder::text AND changes->>'revision'='1' AND changes->>'security_revision'='0'
      AND jsonb_array_length(changes->'changes')=1 AND NOT changes ? 'context_repair'
      AND edge @> '{"present":true,"project_outbound":true,"relation":true,"value":"value","external":null,"outbound_order":"name"}'
      AND NOT edge ? 'context_id' AND NOT coalesce((edge->>'suppressed')::boolean,false)
      AND coalesce(edge->>'source_key_revision','1')='1' AND edge->>'filter_value'=nil::text
      AND (get_byte(uuid_send(target_key),10)*256+get_byte(uuid_send(target_key),11))/16<>home_no
      AND get_byte(uuid_send(slot),10)*256+get_byte(uuid_send(slot),11)=holder_route
      AND get_byte(uuid_send(statement_key),10)*256+get_byte(uuid_send(statement_key),11)=holder_route
      AND edge->>'source_type'<>'schema:Quotation' AND edge->>'order_key' IS NOT NULL
      AND jsonb_array_length(events#>'{2,data,deltas}')=1
      AND delta @> '{"present":true,"sourceVersion":"1","component":{"kind":"relation"},"owner":{"kind":"subject"},"time":{"evidence":"known"}}'
      AND delta#>>'{subject,id}'=holder::text AND delta#>>'{component,key}'=statement_key::text
      AND delta#>>'{owner,key}'=target_key::text AND delta#>>'{time,effectiveAt}' IS NOT NULL
      AND payload->>'order' IS NOT NULL AND payload->>'type' IS NOT NULL
      AND native_birth<>attempt_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Not an initial named holder' USING ERRCODE='PBR01';
  END IF;

  PERFORM 1 FROM core.consumer_checkpoint c
  WHERE (c.partition_no,c.consumer,c.position)=(home_no,'semantic_links',at_position-1)
    AND (c.epoch=home_epoch OR (c.epoch IS NULL AND at_position=1 AND home_epoch=1))
  FOR SHARE OF c NOWAIT;
  IF NOT FOUND OR 3<>(SELECT count(*) FROM (
      SELECT 1 FROM core.outbox e
      WHERE (e.partition_no,e.epoch,e.position)=(home_no,home_epoch,at_position)
        AND e.event_count=3 AND e.payload_state='present' AND e.subject=holder::text
        AND e.id=(events->e.event_seq->>'id')::uuid AND e.type=events->e.event_seq->>'type'
        AND e.data=events->e.event_seq->'data'
      FOR SHARE OF e NOWAIT
    ) slots) THEN
    RAISE EXCEPTION 'Initial holder no longer at original cut' USING ERRCODE='PBR01';
  END IF;

  -- Only an actual compact assertion without a candidate can have this
  -- empty role vector. The terminal original alone cannot establish it.
  PERFORM 1 FROM semantic.subject s
  WHERE (s.route,s.subject_id,s.recorded_transaction_id)=(holder_route,holder,native_birth)
    AND s.visibility='visible' AND NOT s.projection_pending AND s.security_revision=0 AND s.type=edge->>'source_type'
    AND (SELECT (r.revision,r.kind,r.recorded_transaction_id)=(1,'create',native_birth)
         FROM semantic.revision r WHERE (r.route,r.subject_id)=(holder_route,holder)
         ORDER BY r.revision DESC LIMIT 1)
    AND (SELECT f.operation='assert' AND f.relation AND f.log_seq=1 AND f.release IS NOT NULL
              AND (f.statement_id,f.property,f.recorded_transaction_id)=(statement_key,prop,native_birth)
              AND f.body#>>'{value,content}'=target_key::text
         FROM semantic.fact f WHERE (f.route,f.subject_id,f.slot_id)=(holder_route,holder,slot)
         ORDER BY f.log_seq DESC LIMIT 1)
    AND (SELECT (c.epoch,c.position)=(home_epoch,at_position) FROM semantic.erasure_source_commit c
         WHERE (c.partition_no,c.transaction_id)=(home_no,native_birth))
    AND (SELECT d.complete AND (d.original_epoch,d.original_transaction_id)=(home_epoch,native_birth)
         FROM semantic.erasure_delivery d WHERE (d.partition_no,d.source_position)=(home_no,at_position))
    AND (SELECT m.terminal=holder AND m.origin='creation' AND m.recorded_transaction_id=native_birth
              AND m.owner_epoch=home_epoch FROM semantic.identity_epoch_mapping m
         WHERE (m.route,m.original)=(holder_route,holder))
    AND (SELECT g.ready AND g.pending_job IS NULL AND bridge.job_id IS NULL
         FROM semantic.identity_epoch_group g LEFT JOIN semantic.identity_epoch_prearm_bridge bridge
           ON (bridge.partition_no,bridge.generation)=(g.partition_no,g.generation)
         WHERE (g.partition_no,g.terminal)=(home_no,holder))
    AND NOT EXISTS (SELECT FROM semantic.redirect r WHERE (r.route,r.subject_id)=(holder_route,holder))
    AND NOT EXISTS (SELECT FROM semantic.candidate c
                    WHERE (c.route,c.subject_id,c.candidate_id)=(holder_route,holder,statement_key))
    AND NOT EXISTS (SELECT FROM semantic.outbound_link l
                    WHERE (l.route,l.subject_id,l.context_id,l.property,l.filter_value,l.statement_id)
                        = (holder_route,holder,nil,prop,nil,statement_key))
  FOR UPDATE OF s NOWAIT;
  IF NOT FOUND OR NOT semantic.relation_source_copy_allowed(holder,statement_key) THEN
    RAISE EXCEPTION 'Initial holder requires ordinary receiving' USING ERRCODE='PBR01';
  END IF;

  -- No replacement, revival or change of key can take this path.
  INSERT INTO semantic.outbound_link (
    route,subject_id,property,filter_value,order_key,target_subject_id,statement_id,slot_id,
    relation,source_type,source_order_key,outbound_order,source_revision,source_key_revision,
    target_type,value,present,recorded_transaction_id
  ) VALUES (
    holder_route,holder,prop,nil,payload->>'order',target_key,statement_key,slot,
    true,edge->>'source_type',edge->>'order_key','name',1,1,payload->>'type','value',true,attempt_id
  ) ON CONFLICT DO NOTHING RETURNING erasure_key INTO installed;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder already installed' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO semantic.outbound_link_count(route,subject_id,property,filter_value,value)
    VALUES (holder_route,holder,prop,nil,1) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder counter already installed' USING ERRCODE='PBR01';
  END IF;
  INSERT INTO semantic.ordinary_link_delivery (
    partition_no,origin_epoch,origin_position,envelope_id,page_key,receiver_partition,receiver_epoch,
    receiver_transaction_id,holder_original_v1,holder_through,holder_key
  ) VALUES (
    home_no,home_epoch,at_position,birth,'out:'||holder_route||':0',home_no,home_epoch,
    attempt_id,native_birth,through_at,installed
  ) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Initial holder already claimed' USING ERRCODE='PBR01';
  END IF;
END $$;

-- A late basis, inherited role or reused copy must never be certified as
-- nonpersonal. This fires after the ordinary deferred copy capture.
CREATE FUNCTION semantic.confirm_initial_holder() RETURNS trigger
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
CREATE CONSTRAINT TRIGGER confirm_initial_holder AFTER INSERT ON semantic.ordinary_link_delivery
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.receiver_position IS NULL)
  EXECUTE FUNCTION semantic.confirm_initial_holder();
CREATE TRIGGER ordinary_link_delivery_private_immutable BEFORE UPDATE ON semantic.ordinary_link_delivery
  FOR EACH ROW WHEN (OLD.receiver_position IS NULL OR NEW.receiver_position IS NULL)
  EXECUTE FUNCTION semantic.prevent_revision_mutation();

-- migrate:down
DROP TRIGGER ordinary_link_delivery_private_immutable ON semantic.ordinary_link_delivery;
DROP TRIGGER confirm_initial_holder ON semantic.ordinary_link_delivery;
DROP FUNCTION semantic.confirm_initial_holder();
DROP FUNCTION semantic.install_initial_holder(integer,integer,bigint,uuid,jsonb);
ALTER TABLE semantic.ordinary_link_delivery DROP CONSTRAINT ordinary_link_delivery_kind,
  ALTER COLUMN receiver_position SET NOT NULL,
  DROP COLUMN holder_original_v1, DROP COLUMN holder_through, DROP COLUMN holder_key;
