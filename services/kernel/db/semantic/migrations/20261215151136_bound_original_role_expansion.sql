-- migrate:up
-- Discovery reserves four keys for the home and locked original. Each
-- two-role image costs eight more. Keep both the key and byte proofs.
ALTER TABLE semantic.erasure_original
  DROP CONSTRAINT erasure_original_continuation_check,
  ADD CONSTRAINT erasure_original_continuation_check CHECK (
    continuation IS NULL OR (cardinality(images)=12 AND cardinality(continuation)>=1 AND cardinality(continuation)<=12)
  );

CREATE OR REPLACE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now text := pg_current_xact_id()::text;
  origin record;
  home_route integer;
  head record;
  items semantic.original_role_image[];
  basis_key bigint;
  installed_key bigint;
  part semantic.erasure_original;
BEGIN
  IF NEW.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'A Semantic original continuation must be derived at capture' USING ERRCODE='23514';
  END IF;
  -- The native transaction fixes the only possible Subject address. Keep
  -- each witness on its primary key, including when the planner first
  -- encounters a newly populated home.
  SELECT c.position,c.epoch,
         (SELECT b.principal_id FROM editorial.write_basis b
          WHERE (b.partition_no,b.transaction_id)=(p_home,p_tx)
            AND (b.epoch,b.position)=(c.epoch,c.position)
            AND b.principal_kind='account' AND b.requested_by IS NULL
            AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
            AND b.xmin::text=xid_now) AS actor,
         (SELECT ss.erasure_key FROM semantic.record_source_set ss
          WHERE (ss.partition_no,ss.transaction_id)=(p_home,p_tx)
            AND ss.sealed AND ss.native_xid=xid_now AND ss.members<=9) AS set_key,
         (SELECT o.subject::uuid FROM core.outbox o
          WHERE (o.partition_no,o.position,o.event_seq)=(p_home,c.position,0)
            AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
            AND o.xmin::text=xid_now) AS item
    INTO origin
    FROM semantic.erasure_source_commit c
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx) AND c.xmin::text=xid_now
     AND EXISTS (SELECT FROM core.partition h WHERE (h.partition_no,h.epoch,h.position)=(p_home,c.epoch,c.position)
                   AND h.write_state='active' AND h.xmin::text=xid_now);
  IF NOT FOUND OR origin.actor IS NULL OR origin.set_key IS NULL OR origin.item IS NULL
    THEN RETURN NULL; END IF;
  home_route:=get_byte(uuid_send(origin.item),10)*256+get_byte(uuid_send(origin.item),11);
  IF home_route/16<>p_home
     OR NOT EXISTS (SELECT FROM core.receipt r
                    WHERE (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
                      (p_home,'account',origin.actor,'subject.create',current_setting('semantic.birth_receipt',true))
                      AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(p_tx,origin.epoch,origin.position,'present')
                      AND r.xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=origin.actor)
     OR EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=origin.actor)
    THEN RETURN NULL; END IF;
  SELECT origin.actor, origin.item, home_route AS route, origin.position, origin.set_key,
         r.erasure_key AS revision_key, r.release,
         (SELECT s.erasure_key FROM semantic.subject s
          WHERE (s.route,s.subject_id)=(home_route,origin.item) AND s.recorded_transaction_id=p_tx
            AND s.xmin::text=xid_now) AS subject_key,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         (SELECT g.erasure_key FROM semantic.identity_epoch_home_gate g
          WHERE (g.route,g.destination,g.original)=(home_route,origin.item,origin.item)
            AND g.recorded_transaction_id=p_tx AND g.xmin::text=xid_now
            AND g.terminal=origin.item AND m.epoch=g.epoch) AS gate_key
    INTO head
    FROM semantic.revision r, semantic.identity_epoch_mapping m
   WHERE (r.route,r.subject_id,r.revision)=(home_route,origin.item,1)
     AND r.recorded_transaction_id=p_tx AND r.kind='create' AND r.xmin::text=xid_now
     AND (m.route,m.original)=(home_route,origin.item)
     AND m.recorded_transaction_id=p_tx AND m.terminal=origin.item AND m.xmin::text=xid_now;
  IF NOT FOUND OR head.subject_key IS NULL OR head.gate_key IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM semantic.erasure_source_role
      WHERE (partition_no,transaction_id,account_id,role)=(p_home,p_tx,head.actor,'operator') AND xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
                AND (account_id,role)<>(head.actor,'operator')) THEN RETURN NULL; END IF;

  -- The immutable Source image uses the candidate's coordinates when one
  -- exists. On an original with no candidate, an asserted statement keeps
  -- just its statement id. This is the native capture's SELECT INTO miss.
  WITH artifacts AS (
    SELECT * FROM (VALUES
      ('subject',head.subject_key,NULL::uuid,NULL::uuid,NULL::text),
      ('revision',head.revision_key,NULL,NULL,head.release),
      ('identity_epoch_mapping',head.mapping_key,NULL,NULL,NULL),
      ('identity_epoch_home_gate',head.gate_key,NULL,NULL,NULL),
      ('record_source_set',head.set_key,NULL,NULL,NULL)
    ) AS fixed(store,record_key,slot_id,candidate_id,release)
    UNION ALL
    SELECT 'fact',f.erasure_key,CASE WHEN f.statement_id IS NULL THEN f.slot_id END,
           f.statement_id,CASE WHEN f.statement_id IS NULL THEN f.release END
      FROM semantic.fact f WHERE (f.route,f.subject_id)=(head.route,head.item)
        AND f.recorded_transaction_id=p_tx AND f.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set_member a WHERE (a.partition_no,a.transaction_id)=(p_home,p_tx)
        AND a.subject_id=head.item AND a.source_revision=1 AND a.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) a
      WHERE (s.partition_no,s.transaction_id)=(p_home,p_tx)
        AND s.erasure_key=head.set_key AND s.native_xid=xid_now AND s.sealed AND a.subject_id=head.item
    LIMIT 24
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>23
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  -- Reserve one basis in the primary twelve. A continuation contains
  -- two roles per image and fits at most (100 - 4) / (2 * 4) images.
  -- A 24th non-basis image is the overflow witness, never a truncated role.
  IF cardinality(items)>11 THEN
    NEW.continuation:=items[12:cardinality(items)];
    items:=items[1:11];
  END IF;
  basis_key:=nextval('semantic.erasure_record_key');
  NEW.account_id:=head.actor;
  NEW.position:=head.position;
  NEW.subject_id:=head.item;
  NEW.terminal:=head.terminal;
  NEW.identity_epoch:=head.identity_epoch;
  NEW.images:=array_append(items,ROW('write_basis',basis_key,NULL,NULL,NULL,NULL)::semantic.original_role_image);
  IF NEW.continuation IS NOT NULL THEN
    -- A refusal must leave the ordinary scalar path free to claim the basis.
    part:=NEW;
    part.continuation:=NULL;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
    part.images:=NEW.continuation;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id,record_key) VALUES (p_home,p_tx,basis_key)
    ON CONFLICT DO NOTHING RETURNING record_key INTO installed_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF installed_key IS DISTINCT FROM basis_key THEN
    RAISE EXCEPTION 'Native Semantic original basis changed during capture' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_current_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
DECLARE
  actor uuid;
  native_position bigint;
  roles text[];
  same_account boolean;
  provenance_key bigint;
BEGIN
  IF p_tx IS NULL OR p_store IN ('write_basis', 'outbound_link', 'inbound_link')
     OR nullif(current_setting('semantic.erasure_native_transaction', true), '')::uuid IS DISTINCT FROM p_tx THEN
    RETURN false;
  END IF;

  SELECT b.principal_id, p.position INTO actor, native_position
  FROM core.partition p JOIN editorial.write_basis b ON b.partition_no=p.partition_no AND b.transaction_id=p_tx
  WHERE p.partition_no=p_home AND b.principal_kind='account' AND b.position=p.position
    AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000', '00000000-0000-8000-8000-000000000001')
    AND (b.requested_by IS NULL OR b.requested_by !~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$')
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_seal s WHERE s.partition_no=p_home AND s.account_id=b.principal_id)
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_commit c WHERE c.partition_no=p_home AND c.epoch=p.epoch
                    AND c.position=p.position+1 AND c.xmin::text=pg_current_xact_id()::text);
  IF NOT FOUND THEN RETURN false; END IF;

  -- Each native receiving role list admits up to eight entries. Larger historical
  -- unions still use the scalar capture without retaining them all in memory.
  SELECT array_agg(r.role), bool_and(r.account_id=actor) INTO roles, same_account FROM (
    SELECT account_id, role FROM semantic.erasure_copy_role
    WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=p_tx
    UNION ALL
    SELECT account_id, role FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
    LIMIT 17
  ) r;
  IF same_account IS FALSE OR cardinality(roles)>16 THEN RETURN false; END IF;
  roles := array_append(coalesce(roles, ARRAY[]::text[]), 'actor');

  SELECT record_key INTO provenance_key FROM semantic.erasure_provenance
  WHERE partition_no=p_home AND transaction_id=p_tx AND xmin::text=pg_current_xact_id()::text;
  IF NOT FOUND THEN
    INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,p_tx)
    ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
    RETURNING record_key INTO provenance_key;
  END IF;

  INSERT INTO semantic.erasure_locator
    (partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position)
  SELECT p_home,actor,item.role,item.store,item.key,p_tx,native_position,native_position FROM (
    SELECT DISTINCT role, p_store AS store, p_key AS key FROM unnest(roles) AS granted(role)
    UNION ALL
    SELECT 'actor', 'write_basis', provenance_key WHERE NOT EXISTS (
      SELECT FROM semantic.erasure_locator l
      WHERE l.partition_no=p_home AND l.account_id=actor AND l.role='actor' AND l.store='write_basis'
        AND l.record_key=provenance_key AND l.source_transaction_id=p_tx
        AND l.source_position=native_position AND l.delivery_position=native_position
        AND l.xmin::text=pg_current_xact_id()::text
    )
  ) item
  ON CONFLICT(partition_no,account_id,role,store,record_key) DO UPDATE SET
    source_transaction_id=EXCLUDED.source_transaction_id, source_position=EXCLUDED.source_position,
    delivery_position=EXCLUDED.delivery_position,
    state=CASE WHEN erasure_locator.delivery_position IS DISTINCT FROM EXCLUDED.delivery_position
               THEN 'pending' ELSE erasure_locator.state END
  WHERE (erasure_locator.source_transaction_id,erasure_locator.source_position,erasure_locator.delivery_position)
     IS DISTINCT FROM (EXCLUDED.source_transaction_id,EXCLUDED.source_position,EXCLUDED.delivery_position);

  -- The normal locator trigger records every changed original. A previously
  -- complete home also reopens on a repeated report of pending work.
  UPDATE semantic.erasure_home h SET state='local'
  WHERE h.partition_no=p_home AND h.account_id=actor AND h.state='complete'
    AND EXISTS (SELECT FROM semantic.erasure_locator l WHERE l.partition_no=p_home AND l.account_id=actor
                AND l.state='pending' AND ((l.store=p_store AND l.record_key=p_key AND l.role=ANY(roles))
                  OR (l.store='write_basis' AND l.record_key=provenance_key AND l.role='actor')));
  RETURN true;
END; $_$;

CREATE OR REPLACE FUNCTION semantic.capture_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE
 b record; provenance_key bigint; r record; native_position bigint; acting_human uuid;
 native_tx uuid:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 source_tx uuid; previous_account uuid; previous_role text;
 copies bigint:=0; sources bigint:=0; basis_count integer; requested_bytes integer;
 copy_identity text:=repeat('0',64); source_identity text:=repeat('0',64);
 expected_basis_locators integer; expected_basis_bytes integer;
 funded boolean:=current_setting('semantic.identity_receiving_capture',true)='on';
 budget semantic.identity_receiving_capture_pending;
BEGIN
 IF NOT coalesce(funded,false) OR p_store NOT IN ('identity_epoch_receiving_plan','identity_epoch_receiving_record',
    'identity_epoch_receiving_effect','identity_epoch_receiving_custody','identity_epoch_effect_receipt','identity_epoch_step') THEN
  -- Only the original capture trigger can bind a signed receipt to its
  -- actor and native images. The setting nominates a receipt. Match the
  -- actual store and key on this transaction's original before returning.
  IF p_tx=native_tx AND p_store NOT IN ('write_basis','outbound_link','inbound_link')
     AND nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
   IF p_store IN ('subject','record_source_set') THEN
    IF NOT EXISTS(SELECT FROM semantic.erasure_provenance p
                  WHERE p.partition_no=p_home AND p.transaction_id=p_tx) THEN
     INSERT INTO semantic.erasure_original(partition_no,transaction_id) VALUES(p_home,p_tx);
    END IF;
   END IF;
   IF EXISTS (
      SELECT FROM semantic.erasure_original o CROSS JOIN LATERAL unnest(o.images || o.continuation) f
      WHERE o.partition_no=p_home AND o.transaction_id=p_tx AND o.xmin::text=pg_current_xact_id()::text
        AND f.store=p_store AND f.record_key=p_key
   ) THEN RETURN; END IF;
  END IF;
  PERFORM semantic.capture_erasure_roles_unfunded(p_home,p_store,p_key,p_tx);
  RETURN;
 END IF;
 IF funded THEN
  -- Consume one actual event in this DB transaction, not a caller-supplied count or cached proof.
  SELECT * INTO budget FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=pg_current_xact_id()::text AND partition_no=p_home AND store=p_store AND record_key=p_key
   ORDER BY ordinal LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR NOT budget.armed OR budget.source_transaction_id IS DISTINCT FROM p_tx
     OR budget.native_transaction_id IS DISTINCT FROM native_tx THEN
   RAISE EXCEPTION 'identity_receiving_capture_unfunded_event' USING ERRCODE='23514';
  END IF;
  DELETE FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=budget.transaction_xid AND ordinal=budget.ordinal;
 END IF;
 SELECT position INTO native_position FROM core.partition WHERE partition_no=p_home;

 -- Copy and source prefixes use the same two authentic origins. The counter is
 -- their complete aggregate, including repeated account/role pairs in each origin.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
     ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
      AND (account_id,role)>(previous_account,previous_role) ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   copies:=copies+1;
   IF funded AND copies>budget.copy_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_copy_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   copy_identity:=encode(sha256(convert_to(copy_identity||'|copy|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx AND (account_id,role)>(previous_account,previous_role)
     ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   sources:=sources+1;
   IF funded AND sources>budget.source_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_source_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   source_identity:=encode(sha256(convert_to(source_identity||'|source|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 IF funded AND (copies<>budget.copy_roles OR sources<>budget.source_roles) THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_roles_changed' USING ERRCODE='23514';
 END IF;
 IF copy_identity IS DISTINCT FROM budget.copy_identity OR source_identity IS DISTINCT FROM budget.source_identity THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
 END IF;
 -- Each authentic original/native write basis is read independently. Do not
 -- substitute the job's basis for the native command or return early when the
 -- original basis is absent. A shared transaction is visited exactly once.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  expected_basis_locators:=CASE WHEN source_tx=p_tx THEN budget.basis_locators ELSE budget.native_basis_locators END;
  expected_basis_bytes:=CASE WHEN source_tx=p_tx THEN budget.basis_bytes ELSE budget.native_basis_bytes END;
  -- The delegation expression can match only this bounded ASCII length.
  SELECT principal_kind,principal_id,position,
   CASE WHEN octet_length(requested_by)=92 THEN requested_by ELSE NULL END AS requested_by
  INTO b FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=source_tx;
  IF NOT FOUND THEN
   IF expected_basis_locators IS NOT NULL OR expected_basis_bytes IS NOT NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
   END IF;
   CONTINUE;
  END IF;
  requested_bytes:=coalesce(octet_length(b.requested_by),0);
  basis_count:=CASE WHEN b.principal_kind='account' THEN 2 ELSE 0 END
   + CASE WHEN b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN 3 ELSE 0 END;
  IF expected_basis_locators IS DISTINCT FROM basis_count OR expected_basis_bytes IS DISTINCT FROM requested_bytes THEN
   RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,source_tx)
   ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
   RETURNING record_key INTO provenance_key;
  IF b.principal_kind='account' THEN
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor','write_basis',provenance_key,source_tx,b.position);
  END IF;
  IF b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN
   acting_human:=split_part(b.requested_by,':',4)::uuid;
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human','write_basis',provenance_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'delegate',p_store,p_key,source_tx,b.position);
  END IF;
 END LOOP;
END; $_$;

CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  -- These are first-version Facts of a new Subject. Candidate sources,
  -- earlier versions and inherited attribution use the scalar path below.
  -- Every inline record has its own opaque key. Validate their coverage
  -- as a set on the same live packet, including its continuation. A miss
  -- retains the ordinary per-member receipt and scalar capture.
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL
     AND nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid=NEW.transaction_id
     AND EXISTS (
       SELECT FROM semantic.erasure_original o
       WHERE (o.partition_no,o.transaction_id)=(NEW.partition_no,NEW.transaction_id)
         AND o.xmin::text=pg_current_xact_id()::text
         AND ARRAY(SELECT i.record_key FROM unnest(o.images || o.continuation) i
                   WHERE i.store='record_source_set_member')
             @> ARRAY(SELECT m.erasure_key FROM unnest(NEW.initial_sources) m)
     ) THEN RETURN NULL; END IF;
  FOR source_row IN SELECT * FROM unnest(NEW.initial_sources) LOOP
   PERFORM semantic.capture_erasure_roles(NEW.partition_no,'record_source_set_member',source_row.erasure_key,NEW.transaction_id);
  END LOOP;
  RETURN NULL;
 END IF;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 IF TG_TABLE_NAME='record_source_set_member' THEN
  native_route:=(get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11));
  FOR source_row IN
   SELECT 'candidate' store,c.erasure_key,NULL::uuid AS original_tx FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id AND c.revision=NEW.source_revision
   UNION ALL
   SELECT 'fact',f.erasure_key,f.recorded_transaction_id FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
   WHERE f.route=native_route AND f.subject_id=NEW.subject_id AND r.revision=NEW.source_revision
    AND ((NEW.kind='contribution' AND f.statement_id=NEW.candidate_id) OR
      (NEW.kind='terms' AND f.language=NEW.language AND f.kind=CASE NEW.field
        WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END))
  LOOP
   FOR role_row IN SELECT account_id,role FROM semantic.erasure_locator WHERE partition_no=NEW.partition_no
    AND store=source_row.store AND record_key=source_row.erasure_key
    UNION
    SELECT r.account_id,r.role FROM semantic.erasure_original p
       CROSS JOIN LATERAL semantic.original_role_records(p) r
     WHERE source_row.original_tx<>NEW.transaction_id AND p.partition_no=NEW.partition_no
       AND p.transaction_id=source_row.original_tx AND r.store='fact' AND r.record_key=source_row.erasure_key
    LOOP
    PERFORM semantic.record_erasure_locator(NEW.partition_no,role_row.account_id,role_row.role,
      TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id,NULL);
   END LOOP;
  END LOOP;
 END IF;
 RETURN NEW;
END; $$;

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_original WHERE cardinality(continuation)>6) THEN
    RAISE EXCEPTION 'Expand pending wide Semantic originals before reducing the continuation limit';
  END IF;
END; $$;

ALTER TABLE semantic.erasure_original
  DROP CONSTRAINT erasure_original_continuation_check,
  ADD CONSTRAINT erasure_original_continuation_check CHECK (
    continuation IS NULL OR (cardinality(images)=12 AND cardinality(continuation)>=1 AND cardinality(continuation)<=6)
  );

CREATE OR REPLACE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now text := pg_current_xact_id()::text;
  origin record;
  home_route integer;
  head record;
  items semantic.original_role_image[];
  basis_key bigint;
  installed_key bigint;
  part semantic.erasure_original;
BEGIN
  IF NEW.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'A Semantic original continuation must be derived at capture' USING ERRCODE='23514';
  END IF;
  -- The native transaction fixes the only possible Subject address. Keep
  -- each witness on its primary key, including when the planner first
  -- encounters a newly populated home.
  SELECT c.position,c.epoch,
         (SELECT b.principal_id FROM editorial.write_basis b
          WHERE (b.partition_no,b.transaction_id)=(p_home,p_tx)
            AND (b.epoch,b.position)=(c.epoch,c.position)
            AND b.principal_kind='account' AND b.requested_by IS NULL
            AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
            AND b.xmin::text=xid_now) AS actor,
         (SELECT ss.erasure_key FROM semantic.record_source_set ss
          WHERE (ss.partition_no,ss.transaction_id)=(p_home,p_tx)
            AND ss.sealed AND ss.native_xid=xid_now AND ss.members<=6) AS set_key,
         (SELECT o.subject::uuid FROM core.outbox o
          WHERE (o.partition_no,o.position,o.event_seq)=(p_home,c.position,0)
            AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
            AND o.xmin::text=xid_now) AS item
    INTO origin
    FROM semantic.erasure_source_commit c
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx) AND c.xmin::text=xid_now
     AND EXISTS (SELECT FROM core.partition h WHERE (h.partition_no,h.epoch,h.position)=(p_home,c.epoch,c.position)
                   AND h.write_state='active' AND h.xmin::text=xid_now);
  IF NOT FOUND OR origin.actor IS NULL OR origin.set_key IS NULL OR origin.item IS NULL
    THEN RETURN NULL; END IF;
  home_route:=get_byte(uuid_send(origin.item),10)*256+get_byte(uuid_send(origin.item),11);
  IF home_route/16<>p_home
     OR NOT EXISTS (SELECT FROM core.receipt r
                    WHERE (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
                      (p_home,'account',origin.actor,'subject.create',current_setting('semantic.birth_receipt',true))
                      AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(p_tx,origin.epoch,origin.position,'present')
                      AND r.xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=origin.actor)
     OR EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=origin.actor)
    THEN RETURN NULL; END IF;
  SELECT origin.actor, origin.item, home_route AS route, origin.position, origin.set_key,
         r.erasure_key AS revision_key, r.release,
         (SELECT s.erasure_key FROM semantic.subject s
          WHERE (s.route,s.subject_id)=(home_route,origin.item) AND s.recorded_transaction_id=p_tx
            AND s.xmin::text=xid_now) AS subject_key,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         (SELECT g.erasure_key FROM semantic.identity_epoch_home_gate g
          WHERE (g.route,g.destination,g.original)=(home_route,origin.item,origin.item)
            AND g.recorded_transaction_id=p_tx AND g.xmin::text=xid_now
            AND g.terminal=origin.item AND m.epoch=g.epoch) AS gate_key
    INTO head
    FROM semantic.revision r, semantic.identity_epoch_mapping m
   WHERE (r.route,r.subject_id,r.revision)=(home_route,origin.item,1)
     AND r.recorded_transaction_id=p_tx AND r.kind='create' AND r.xmin::text=xid_now
     AND (m.route,m.original)=(home_route,origin.item)
     AND m.recorded_transaction_id=p_tx AND m.terminal=origin.item AND m.xmin::text=xid_now;
  IF NOT FOUND OR head.subject_key IS NULL OR head.gate_key IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM semantic.erasure_source_role
      WHERE (partition_no,transaction_id,account_id,role)=(p_home,p_tx,head.actor,'operator') AND xmin::text=xid_now)
     OR EXISTS (SELECT FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
                AND (account_id,role)<>(head.actor,'operator')) THEN RETURN NULL; END IF;

  -- The immutable Source image uses the candidate's coordinates when one
  -- exists. On an original with no candidate, an asserted statement keeps
  -- just its statement id. This is the native capture's SELECT INTO miss.
  WITH artifacts AS (
    SELECT * FROM (VALUES
      ('subject',head.subject_key,NULL::uuid,NULL::uuid,NULL::text),
      ('revision',head.revision_key,NULL,NULL,head.release),
      ('identity_epoch_mapping',head.mapping_key,NULL,NULL,NULL),
      ('identity_epoch_home_gate',head.gate_key,NULL,NULL,NULL),
      ('record_source_set',head.set_key,NULL,NULL,NULL)
    ) AS fixed(store,record_key,slot_id,candidate_id,release)
    UNION ALL
    SELECT 'fact',f.erasure_key,CASE WHEN f.statement_id IS NULL THEN f.slot_id END,
           f.statement_id,CASE WHEN f.statement_id IS NULL THEN f.release END
      FROM semantic.fact f WHERE (f.route,f.subject_id)=(head.route,head.item)
        AND f.recorded_transaction_id=p_tx AND f.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set_member a WHERE (a.partition_no,a.transaction_id)=(p_home,p_tx)
        AND a.subject_id=head.item AND a.source_revision=1 AND a.xmin::text=xid_now
    UNION ALL
    SELECT 'record_source_set_member',a.erasure_key,NULL,a.candidate_id,NULL
      FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) a
      WHERE (s.partition_no,s.transaction_id)=(p_home,p_tx)
        AND s.erasure_key=head.set_key AND s.native_xid=xid_now AND s.sealed AND a.subject_id=head.item
    LIMIT 18
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>17
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  -- Leave room for the sole basis in the primary twelve. The eighteenth
  -- non-basis image above is an overflow sentinel, never an omitted role.
  IF cardinality(items)>11 THEN
    NEW.continuation:=items[12:cardinality(items)];
    items:=items[1:11];
  END IF;
  basis_key:=nextval('semantic.erasure_record_key');
  NEW.account_id:=head.actor;
  NEW.position:=head.position;
  NEW.subject_id:=head.item;
  NEW.terminal:=head.terminal;
  NEW.identity_epoch:=head.identity_epoch;
  NEW.images:=array_append(items,ROW('write_basis',basis_key,NULL,NULL,NULL,NULL)::semantic.original_role_image);
  IF NEW.continuation IS NOT NULL THEN
    -- A refusal must leave the ordinary scalar path free to claim the basis.
    part:=NEW;
    part.continuation:=NULL;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
    part.images:=NEW.continuation;
    IF NOT EXISTS (SELECT FROM semantic.original_expansion_cost(NEW,part)) THEN RETURN NULL; END IF;
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id,record_key) VALUES (p_home,p_tx,basis_key)
    ON CONFLICT DO NOTHING RETURNING record_key INTO installed_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF installed_key IS DISTINCT FROM basis_key THEN
    RAISE EXCEPTION 'Native Semantic original basis changed during capture' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.capture_current_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS boolean
    LANGUAGE plpgsql
    AS $_$
DECLARE
  actor uuid;
  native_position bigint;
  roles text[];
  same_account boolean;
  provenance_key bigint;
BEGIN
  IF p_tx IS NULL OR p_store IN ('write_basis', 'outbound_link', 'inbound_link')
     OR nullif(current_setting('semantic.erasure_native_transaction', true), '')::uuid IS DISTINCT FROM p_tx THEN
    RETURN false;
  END IF;

  -- An executor may offer an original only by its authenticated receipt.
  -- Unrecognized keys and copies retain independent scalar capture.
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
    IF p_store IN ('subject','record_source_set') AND NOT EXISTS (
        SELECT FROM semantic.erasure_provenance p WHERE p.partition_no=p_home AND p.transaction_id=p_tx
      ) THEN
      INSERT INTO semantic.erasure_original(partition_no,transaction_id) VALUES (p_home,p_tx);
    END IF;
    IF EXISTS (SELECT FROM semantic.erasure_original o CROSS JOIN LATERAL unnest(o.images || o.continuation) f
               WHERE o.partition_no=p_home AND o.transaction_id=p_tx AND o.xmin::text=pg_current_xact_id()::text
                 AND f.store=p_store AND f.record_key=p_key) THEN RETURN true; END IF;
  END IF;

  SELECT b.principal_id, p.position INTO actor, native_position
  FROM core.partition p JOIN editorial.write_basis b ON b.partition_no=p.partition_no AND b.transaction_id=p_tx
  WHERE p.partition_no=p_home AND b.principal_kind='account' AND b.position=p.position
    AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000', '00000000-0000-8000-8000-000000000001')
    AND (b.requested_by IS NULL OR b.requested_by !~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$')
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_seal s WHERE s.partition_no=p_home AND s.account_id=b.principal_id)
    AND NOT EXISTS (SELECT FROM semantic.erasure_source_commit c WHERE c.partition_no=p_home AND c.epoch=p.epoch
                    AND c.position=p.position+1 AND c.xmin::text=pg_current_xact_id()::text);
  IF NOT FOUND THEN RETURN false; END IF;

  -- Each native receiving role list admits up to eight entries. Larger historical
  -- unions still use the scalar capture without retaining them all in memory.
  SELECT array_agg(r.role), bool_and(r.account_id=actor) INTO roles, same_account FROM (
    SELECT account_id, role FROM semantic.erasure_copy_role
    WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=p_tx
    UNION ALL
    SELECT account_id, role FROM semantic.erasure_source_role WHERE partition_no=p_home AND transaction_id=p_tx
    LIMIT 17
  ) r;
  IF same_account IS FALSE OR cardinality(roles)>16 THEN RETURN false; END IF;
  roles := array_append(coalesce(roles, ARRAY[]::text[]), 'actor');

  SELECT record_key INTO provenance_key FROM semantic.erasure_provenance
  WHERE partition_no=p_home AND transaction_id=p_tx AND xmin::text=pg_current_xact_id()::text;
  IF NOT FOUND THEN
    INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,p_tx)
    ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
    RETURNING record_key INTO provenance_key;
  END IF;

  INSERT INTO semantic.erasure_locator
    (partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position)
  SELECT p_home,actor,item.role,item.store,item.key,p_tx,native_position,native_position FROM (
    SELECT DISTINCT role, p_store AS store, p_key AS key FROM unnest(roles) AS granted(role)
    UNION ALL
    SELECT 'actor', 'write_basis', provenance_key WHERE NOT EXISTS (
      SELECT FROM semantic.erasure_locator l
      WHERE l.partition_no=p_home AND l.account_id=actor AND l.role='actor' AND l.store='write_basis'
        AND l.record_key=provenance_key AND l.source_transaction_id=p_tx
        AND l.source_position=native_position AND l.delivery_position=native_position
        AND l.xmin::text=pg_current_xact_id()::text
    )
  ) item
  ON CONFLICT(partition_no,account_id,role,store,record_key) DO UPDATE SET
    source_transaction_id=EXCLUDED.source_transaction_id, source_position=EXCLUDED.source_position,
    delivery_position=EXCLUDED.delivery_position,
    state=CASE WHEN erasure_locator.delivery_position IS DISTINCT FROM EXCLUDED.delivery_position
               THEN 'pending' ELSE erasure_locator.state END
  WHERE (erasure_locator.source_transaction_id,erasure_locator.source_position,erasure_locator.delivery_position)
     IS DISTINCT FROM (EXCLUDED.source_transaction_id,EXCLUDED.source_position,EXCLUDED.delivery_position);

  -- The normal locator trigger records every changed original. A previously
  -- complete home also reopens on a repeated report of pending work.
  UPDATE semantic.erasure_home h SET state='local'
  WHERE h.partition_no=p_home AND h.account_id=actor AND h.state='complete'
    AND EXISTS (SELECT FROM semantic.erasure_locator l WHERE l.partition_no=p_home AND l.account_id=actor
                AND l.state='pending' AND ((l.store=p_store AND l.record_key=p_key AND l.role=ANY(roles))
                  OR (l.store='write_basis' AND l.record_key=provenance_key AND l.role='actor')));
  RETURN true;
END; $_$;

CREATE OR REPLACE FUNCTION semantic.capture_erasure_roles(p_home integer, p_store text, p_key bigint, p_tx uuid) RETURNS void
    LANGUAGE plpgsql
    AS $_$
DECLARE
 b record; provenance_key bigint; r record; native_position bigint; acting_human uuid;
 native_tx uuid:=nullif(current_setting('semantic.erasure_native_transaction',true),'')::uuid;
 source_tx uuid; previous_account uuid; previous_role text;
 copies bigint:=0; sources bigint:=0; basis_count integer; requested_bytes integer;
 copy_identity text:=repeat('0',64); source_identity text:=repeat('0',64);
 expected_basis_locators integer; expected_basis_bytes integer;
 funded boolean:=current_setting('semantic.identity_receiving_capture',true)='on';
 budget semantic.identity_receiving_capture_pending;
BEGIN
 IF NOT coalesce(funded,false) OR p_store NOT IN ('identity_epoch_receiving_plan','identity_epoch_receiving_record',
    'identity_epoch_receiving_effect','identity_epoch_receiving_custody','identity_epoch_effect_receipt','identity_epoch_step') THEN
  PERFORM semantic.capture_erasure_roles_unfunded(p_home,p_store,p_key,p_tx);
  RETURN;
 END IF;
 IF funded THEN
  -- Consume one actual event in this DB transaction, not a caller-supplied count or cached proof.
  SELECT * INTO budget FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=pg_current_xact_id()::text AND partition_no=p_home AND store=p_store AND record_key=p_key
   ORDER BY ordinal LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR NOT budget.armed OR budget.source_transaction_id IS DISTINCT FROM p_tx
     OR budget.native_transaction_id IS DISTINCT FROM native_tx THEN
   RAISE EXCEPTION 'identity_receiving_capture_unfunded_event' USING ERRCODE='23514';
  END IF;
  DELETE FROM semantic.identity_receiving_capture_pending
   WHERE transaction_xid=budget.transaction_xid AND ordinal=budget.ordinal;
 END IF;
 SELECT position INTO native_position FROM core.partition WHERE partition_no=p_home;

 -- Copy and source prefixes use the same two authentic origins. The counter is
 -- their complete aggregate, including repeated account/role pairs in each origin.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
     ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_copy_role
     WHERE partition_no=p_home AND store=p_store AND record_key=p_key AND transaction_id=source_tx
      AND (account_id,role)>(previous_account,previous_role) ORDER BY erasure_copy_role.account_id,erasure_copy_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   copies:=copies+1;
   IF funded AND copies>budget.copy_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_copy_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   copy_identity:=encode(sha256(convert_to(copy_identity||'|copy|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  previous_account:=NULL; previous_role:=NULL;
  LOOP
   IF previous_account IS NULL THEN
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   ELSE
    SELECT account_id,CASE WHEN octet_length(role)<=12 THEN CASE WHEN role IN ('actor','author','editor','acting-human','delegate','owner','subject','operator') THEN role END END AS role INTO r FROM semantic.erasure_source_role
     WHERE partition_no=p_home AND transaction_id=source_tx AND (account_id,role)>(previous_account,previous_role)
     ORDER BY erasure_source_role.account_id,erasure_source_role.role LIMIT 1;
   END IF;
   EXIT WHEN NOT FOUND;
   sources:=sources+1;
   IF funded AND sources>budget.source_roles THEN
    RAISE EXCEPTION 'identity_receiving_capture_source_funding_changed' USING ERRCODE='23514';
   END IF;
   IF r.role IS NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
   END IF;
   source_identity:=encode(sha256(convert_to(source_identity||'|source|'||source_tx::text||'|'||r.account_id::text||'|'||r.role,'UTF8')),'hex');
   PERFORM semantic.record_erasure_locator(p_home,r.account_id,r.role,p_store,p_key,source_tx,CASE WHEN source_tx=native_tx THEN native_position ELSE semantic.erasure_original_role_position(p_home,source_tx) END);
   previous_account:=r.account_id; previous_role:=r.role;
  END LOOP;
 END LOOP;
 IF funded AND (copies<>budget.copy_roles OR sources<>budget.source_roles) THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_roles_changed' USING ERRCODE='23514';
 END IF;
 IF copy_identity IS DISTINCT FROM budget.copy_identity OR source_identity IS DISTINCT FROM budget.source_identity THEN
  RAISE EXCEPTION 'identity_receiving_capture_original_identity_changed' USING ERRCODE='23514';
 END IF;
 -- Each authentic original/native write basis is read independently. Do not
 -- substitute the job's basis for the native command or return early when the
 -- original basis is absent. A shared transaction is visited exactly once.
 FOREACH source_tx IN ARRAY ARRAY[p_tx,CASE WHEN native_tx IS DISTINCT FROM p_tx THEN native_tx ELSE NULL END] LOOP
  CONTINUE WHEN source_tx IS NULL;
  expected_basis_locators:=CASE WHEN source_tx=p_tx THEN budget.basis_locators ELSE budget.native_basis_locators END;
  expected_basis_bytes:=CASE WHEN source_tx=p_tx THEN budget.basis_bytes ELSE budget.native_basis_bytes END;
  -- The delegation expression can match only this bounded ASCII length.
  SELECT principal_kind,principal_id,position,
   CASE WHEN octet_length(requested_by)=92 THEN requested_by ELSE NULL END AS requested_by
  INTO b FROM editorial.write_basis WHERE partition_no=p_home AND transaction_id=source_tx;
  IF NOT FOUND THEN
   IF expected_basis_locators IS NOT NULL OR expected_basis_bytes IS NOT NULL THEN
    RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
   END IF;
   CONTINUE;
  END IF;
  requested_bytes:=coalesce(octet_length(b.requested_by),0);
  basis_count:=CASE WHEN b.principal_kind='account' THEN 2 ELSE 0 END
   + CASE WHEN b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN 3 ELSE 0 END;
  IF expected_basis_locators IS DISTINCT FROM basis_count OR expected_basis_bytes IS DISTINCT FROM requested_bytes THEN
   RAISE EXCEPTION 'identity_receiving_capture_basis_changed' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES(p_home,source_tx)
   ON CONFLICT(partition_no,transaction_id) DO UPDATE SET transaction_id=EXCLUDED.transaction_id
   RETURNING record_key INTO provenance_key;
  IF b.principal_kind='account' THEN
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'actor','write_basis',provenance_key,source_tx,b.position);
  END IF;
  IF b.requested_by ~ '^urn:rezics:request:[0-9a-f-]{36}:[0-9a-f-]{36}$' THEN
   acting_human:=split_part(b.requested_by,':',4)::uuid;
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human',p_store,p_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,acting_human,'acting-human','write_basis',provenance_key,source_tx,b.position);
   PERFORM semantic.record_erasure_locator(p_home,b.principal_id,'delegate',p_store,p_key,source_tx,b.position);
  END IF;
 END LOOP;
END; $_$;

CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 IF TG_OP='UPDATE' THEN
  -- These are first-version Facts of a new Subject. Candidate sources,
  -- earlier versions and inherited attribution use the scalar path below.
  FOR source_row IN SELECT * FROM unnest(NEW.initial_sources) LOOP
   PERFORM semantic.capture_erasure_roles(NEW.partition_no,'record_source_set_member',source_row.erasure_key,NEW.transaction_id);
  END LOOP;
  RETURN NULL;
 END IF;
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 IF TG_TABLE_NAME='record_source_set_member' THEN
  native_route:=(get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11));
  FOR source_row IN
   SELECT 'candidate' store,c.erasure_key,NULL::uuid AS original_tx FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id AND c.revision=NEW.source_revision
   UNION ALL
   SELECT 'fact',f.erasure_key,f.recorded_transaction_id FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
   WHERE f.route=native_route AND f.subject_id=NEW.subject_id AND r.revision=NEW.source_revision
    AND ((NEW.kind='contribution' AND f.statement_id=NEW.candidate_id) OR
      (NEW.kind='terms' AND f.language=NEW.language AND f.kind=CASE NEW.field
        WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END))
  LOOP
   FOR role_row IN SELECT account_id,role FROM semantic.erasure_locator WHERE partition_no=NEW.partition_no
    AND store=source_row.store AND record_key=source_row.erasure_key
    UNION
    SELECT r.account_id,r.role FROM semantic.erasure_original p
       CROSS JOIN LATERAL semantic.original_role_records(p) r
     WHERE source_row.original_tx<>NEW.transaction_id AND p.partition_no=NEW.partition_no
       AND p.transaction_id=source_row.original_tx AND r.store='fact' AND r.record_key=source_row.erasure_key
    LOOP
    PERFORM semantic.record_erasure_locator(NEW.partition_no,role_row.account_id,role_row.role,
      TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id,NULL);
   END LOOP;
  END LOOP;
 END IF;
 RETURN NEW;
END; $$;
