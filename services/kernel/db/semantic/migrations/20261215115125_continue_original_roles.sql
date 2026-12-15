-- migrate:up
-- A direct Subject can retain up to six more native images on its one
-- original. It still establishes exactly one account and source position.
ALTER TABLE semantic.erasure_original
  ADD COLUMN continuation semantic.original_role_image[],
  ADD CONSTRAINT erasure_original_continuation_check CHECK (
    continuation IS NULL OR (cardinality(images)=12 AND cardinality(continuation)>=1 AND cardinality(continuation)<=6)
  );

CREATE OR REPLACE FUNCTION semantic.original_role_records(p semantic.erasure_original) RETURNS TABLE(partition_no integer, account_id uuid, role text, store text, record_key bigint, delivery_position bigint, source_transaction_id uuid, source_position bigint, native_present boolean, original uuid, previous_terminal uuid, identity_epoch bigint, slot_id uuid, candidate_id uuid, property text, release text)
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT p.partition_no,p.account_id,r.role,f.store,f.record_key,p.position,p.transaction_id,p.position,
    true, CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.subject_id END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.terminal END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.identity_epoch END,
    f.slot_id,f.candidate_id,f.property,f.release
  FROM unnest(p.images || p.continuation) f CROSS JOIN (VALUES ('actor'),('operator')) r(role)
  WHERE f.store<>'write_basis' OR r.role='actor'
$$;

CREATE FUNCTION semantic.original_expansion_cost(packet semantic.erasure_original, part semantic.erasure_original) RETURNS TABLE(roles integer, bytes integer)
    LANGUAGE sql STABLE STRICT
    AS $$
  -- The immutable Source and live locator and their retirement proofs
  -- cost four keys per role. Charge the entire locked packet on each turn.
  SELECT count(*)::integer,pg_column_size(packet)+4*sum(pg_column_size(r))::integer
    FROM semantic.original_role_records(part) r
  HAVING count(*)>0 AND 4*count(*)+4<=100
     AND pg_column_size(packet)+4*sum(pg_column_size(r))<=65536
$$;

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

CREATE OR REPLACE FUNCTION semantic.enroll_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  xid_now text := pg_current_xact_id()::text;
  terminal record;
BEGIN
  -- The packet was assembled from these actual native keys and receipt
  -- in this transaction. A mixed delivery must use ordinary admission.
  SELECT p.position,p.account_id,p.transaction_id,p.partition_no,p.images || p.continuation AS images INTO terminal
    FROM semantic.erasure_original p JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
    WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.original_transaction_id
      AND c.epoch=NEW.original_epoch AND p.position=NEW.source_position AND p.xmin::text=xid_now;
  IF FOUND THEN
    IF EXISTS (SELECT FROM semantic.erasure_source_role s WHERE s.partition_no=NEW.partition_no
               AND s.transaction_id=NEW.original_transaction_id AND (s.account_id,s.role)<>(terminal.account_id,'operator'))
       OR EXISTS (SELECT FROM unnest(terminal.images) f JOIN semantic.erasure_copy_role r
           ON (r.partition_no,r.store,r.record_key,r.transaction_id)=
              (NEW.partition_no,f.store,f.record_key,NEW.original_transaction_id))
       THEN RAISE EXCEPTION 'Native Semantic original roles changed during capture' USING ERRCODE='23514'; END IF;
    IF EXISTS (SELECT FROM semantic.erasure_locator l
        WHERE l.partition_no=NEW.partition_no AND l.delivery_position=NEW.source_position)
       OR EXISTS (SELECT FROM semantic.erasure_home h
        WHERE h.partition_no=NEW.partition_no AND h.account_id=terminal.account_id) THEN RETURN NULL; END IF;
    SELECT f.store,f.record_key INTO NEW.after_store,NEW.after_key
      FROM unnest(terminal.images) f ORDER BY f.store DESC,f.record_key DESC LIMIT 1;
    NEW.after_role:=CASE WHEN NEW.after_store='write_basis' THEN 'actor' ELSE 'operator' END;
    NEW.after_account:=terminal.account_id;
    RETURN NEW;
  END IF;

  RETURN NULL;
END; $$;

CREATE OR REPLACE FUNCTION semantic.birth_holder_origin(home_no integer, native_id uuid) RETURNS TABLE(source_route integer, holder uuid, epoch integer, original_position bigint, event_id uuid, prop text, statement_key uuid, slot uuid, target uuid, source_order text)
    LANGUAGE sql STABLE STRICT
    AS $$
  WITH original AS MATERIALIZED (
    SELECT o.subject_id AS subject, o.position, d.original_epoch AS epoch, o.images || o.continuation AS images,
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


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ordinary_link_delivery; Type: TABLE; Schema: semantic; Owner: -
--

CREATE TABLE semantic.ordinary_link_delivery (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    envelope_id uuid NOT NULL,
    page_key text NOT NULL,
    receiver_partition integer NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_position bigint,
    receiver_transaction_id uuid NOT NULL,
    holder_original_v1 uuid,
    holder_through bigint,
    holder_key bigint,
    CONSTRAINT ordinary_link_delivery_kind CHECK ((((receiver_position IS NOT NULL) AND (holder_original_v1 IS NULL) AND (holder_through IS NULL) AND (holder_key IS NULL)) OR ((receiver_position IS NULL) AND (holder_original_v1 IS NOT NULL) AND (holder_through IS NOT NULL) AND (holder_key IS NOT NULL) AND (receiver_partition = partition_no) AND (receiver_epoch = origin_epoch) AND (holder_through >= origin_position) AND (receiver_transaction_id <> holder_original_v1) AND (page_key ~ '^out:[0-9]+:0$'::text)))),
    CONSTRAINT ordinary_link_delivery_origin_epoch_check CHECK ((origin_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_origin_position_check CHECK ((origin_position > 0)),
    CONSTRAINT ordinary_link_delivery_page_key_check CHECK (((page_key = 'complete'::text) OR (page_key ~ '^(in|out):[0-9]+:[0-9]+$'::text))),
    CONSTRAINT ordinary_link_delivery_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT ordinary_link_delivery_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_receiver_partition_check CHECK (((receiver_partition >= 0) AND (receiver_partition <= 4095))),
    CONSTRAINT ordinary_link_delivery_receiver_position_check CHECK ((receiver_position > 0))
);

CREATE OR REPLACE FUNCTION semantic.require_expanded_original() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE part semantic.erasure_original;
BEGIN
  part:=OLD;
  IF TG_OP='UPDATE' THEN
    -- Clearing the proved continuation is the only permitted mutation.
    part.continuation:=NULL;
    IF OLD.continuation IS NULL OR NEW IS DISTINCT FROM part THEN
      RAISE EXCEPTION 'Invalid Semantic original transition' USING ERRCODE='23514';
    END IF;
    part.images:=OLD.continuation;
  ELSIF OLD.continuation IS NOT NULL THEN
    RAISE EXCEPTION 'Semantic original has an unretired continuation' USING ERRCODE='23514';
  END IF;
  IF EXISTS (
    SELECT FROM semantic.original_role_records(part) r
    LEFT JOIN semantic.erasure_locator l USING(partition_no,account_id,store,record_key,role)
    LEFT JOIN semantic.erasure_source_record d
      ON (d.partition_no,d.account_id,d.store,d.record_key,d.role,d.delivery_position,d.origin_key)=
        (r.partition_no,r.account_id,r.store,r.record_key,r.role,r.delivery_position,
          r.source_transaction_id::text||'/'||r.source_position::text)
    WHERE (l.delivery_position>=r.delivery_position) IS NOT TRUE OR d.native_present IS NOT TRUE
       OR (d.original,d.previous_terminal,d.identity_epoch,d.slot_id,d.candidate_id,d.property,d.release)
          IS DISTINCT FROM (r.original,r.previous_terminal,r.identity_epoch,r.slot_id,r.candidate_id,r.property,r.release)
  ) THEN RAISE EXCEPTION 'Incomplete original Semantic role expansion' USING ERRCODE='23514'; END IF;
  IF TG_OP='UPDATE' THEN RETURN NEW; END IF;
  RETURN OLD;
END; $$;

CREATE OR REPLACE FUNCTION semantic.expand_original_roles(p_home integer, p_tx uuid, p_actor uuid) RETURNS TABLE(roles integer, bytes integer)
    LANGUAGE plpgsql
    AS $$
DECLARE
  packet semantic.erasure_original;
  part semantic.erasure_original;
BEGIN
  SELECT * INTO packet FROM semantic.erasure_original
  WHERE partition_no=p_home AND transaction_id=p_tx AND account_id=p_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  part:=packet;
  IF packet.continuation IS NOT NULL THEN
    part.images:=packet.continuation;
    part.continuation:=NULL;
  END IF;
  SELECT c.roles,c.bytes INTO roles,bytes FROM semantic.original_expansion_cost(packet,part) c;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semantic original expansion exceeds native bounds' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_source_record(partition_no,account_id,role,store,record_key,delivery_position,
    source_transaction_id,source_position,native_present,original,previous_terminal,identity_epoch,
    slot_id,candidate_id,property,release)
    SELECT * FROM semantic.original_role_records(part) ON CONFLICT DO NOTHING;
  INSERT INTO semantic.erasure_locator(partition_no,account_id,role,store,record_key,
    source_transaction_id,source_position,delivery_position)
    SELECT partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position
      FROM semantic.original_role_records(part)
    ON CONFLICT (partition_no,store,record_key,account_id,role) DO NOTHING;
  IF packet.continuation IS NOT NULL THEN
    UPDATE semantic.erasure_original SET continuation=NULL WHERE partition_no=p_home AND transaction_id=p_tx;
  ELSE
    DELETE FROM semantic.erasure_original WHERE partition_no=p_home AND transaction_id=p_tx;
  END IF;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Semantic original retirement failed' USING ERRCODE='23514';
  END IF;
  RETURN NEXT;
END; $$;

CREATE OR REPLACE FUNCTION semantic.try_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE packet record;
BEGIN
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
    INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete,original_transaction_id,original_epoch)
      SELECT partition_no,position,true,transaction_id,epoch FROM semantic.erasure_source_commit
      WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id
      ON CONFLICT (partition_no,source_position) DO NOTHING;
    IF NOT FOUND THEN
      -- Refused enrollment is still the producer's obligation. Publish all
      -- ordinary scalar roles before commit, including a possible continuation.
      SELECT p.account_id,p.continuation IS NOT NULL AS extra INTO packet
        FROM semantic.erasure_original p WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.transaction_id;
      IF FOUND THEN
        IF packet.extra THEN
          PERFORM semantic.expand_original_roles(NEW.partition_no,NEW.transaction_id,packet.account_id);
        END IF;
        PERFORM semantic.expand_original_roles(NEW.partition_no,NEW.transaction_id,packet.account_id);
        IF NOT FOUND OR EXISTS (SELECT FROM semantic.erasure_original
            WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id) THEN
          RAISE EXCEPTION 'Incomplete Semantic original fallback' USING ERRCODE='23514';
        END IF;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER erasure_original_immutable ON semantic.erasure_original;
CREATE TRIGGER erasure_original_immutable BEFORE UPDATE ON semantic.erasure_original FOR EACH ROW EXECUTE FUNCTION semantic.require_expanded_original();

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_original WHERE continuation IS NOT NULL) THEN
    RAISE EXCEPTION 'Expand pending Semantic continuations before removing their storage';
  END IF;
END; $$;

DROP TRIGGER erasure_original_immutable ON semantic.erasure_original;
CREATE TRIGGER erasure_original_immutable BEFORE UPDATE ON semantic.erasure_original FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

CREATE OR REPLACE FUNCTION semantic.try_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
    INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete,original_transaction_id,original_epoch)
      SELECT partition_no,position,true,transaction_id,epoch FROM semantic.erasure_source_commit
      WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id
      ON CONFLICT (partition_no,source_position) DO NOTHING;
    IF NOT FOUND THEN
      PERFORM semantic.expand_original_roles(p.partition_no,p.transaction_id,p.account_id)
        FROM semantic.erasure_original p WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.transaction_id;
    END IF;
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.expand_original_roles(p_home integer, p_tx uuid, p_actor uuid) RETURNS TABLE(roles integer, bytes integer)
    LANGUAGE plpgsql
    AS $$
DECLARE packet semantic.erasure_original;
BEGIN
  SELECT * INTO packet FROM semantic.erasure_original
  WHERE partition_no=p_home AND transaction_id=p_tx AND account_id=p_actor FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  roles:=cardinality(packet.images)*2-1;
  SELECT pg_column_size(packet)+4*sum(pg_column_size(r))::integer INTO bytes
    FROM semantic.original_role_records(packet) r;
  IF roles>24 OR bytes>65536 THEN
    RAISE EXCEPTION 'Semantic original expansion exceeds native bounds' USING ERRCODE='23514';
  END IF;
  INSERT INTO semantic.erasure_source_record(partition_no,account_id,role,store,record_key,delivery_position,
    source_transaction_id,source_position,native_present,original,previous_terminal,identity_epoch,
    slot_id,candidate_id,property,release)
    SELECT * FROM semantic.original_role_records(packet) ON CONFLICT DO NOTHING;
  INSERT INTO semantic.erasure_locator(partition_no,account_id,role,store,record_key,
    source_transaction_id,source_position,delivery_position)
    SELECT partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position
      FROM semantic.original_role_records(packet)
    ON CONFLICT (partition_no,store,record_key,account_id,role) DO NOTHING;
  DELETE FROM semantic.erasure_original WHERE partition_no=p_home AND transaction_id=p_tx;
  RETURN NEXT;
END; $$;

CREATE OR REPLACE FUNCTION semantic.require_expanded_original() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (
    SELECT FROM semantic.original_role_records(OLD) r
    LEFT JOIN semantic.erasure_locator l USING(partition_no,account_id,store,record_key,role)
    LEFT JOIN semantic.erasure_source_record d
      ON (d.partition_no,d.account_id,d.store,d.record_key,d.role,d.delivery_position,d.origin_key)=
        (r.partition_no,r.account_id,r.store,r.record_key,r.role,r.delivery_position,
          r.source_transaction_id::text||'/'||r.source_position::text)
    WHERE (l.delivery_position>=r.delivery_position) IS NOT TRUE OR d.native_present IS NOT TRUE
       OR (d.original,d.previous_terminal,d.identity_epoch,d.slot_id,d.candidate_id,d.property,d.release)
          IS DISTINCT FROM (r.original,r.previous_terminal,r.identity_epoch,r.slot_id,r.candidate_id,r.property,r.release)
  ) THEN RAISE EXCEPTION 'Incomplete original Semantic role expansion' USING ERRCODE='23514'; END IF;
  RETURN OLD;
END; $$;

CREATE OR REPLACE FUNCTION semantic.birth_holder_origin(home_no integer, native_id uuid) RETURNS TABLE(source_route integer, holder uuid, epoch integer, original_position bigint, event_id uuid, prop text, statement_key uuid, slot uuid, target uuid, source_order text)
    LANGUAGE sql STABLE STRICT
    AS $$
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


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: ordinary_link_delivery; Type: TABLE; Schema: semantic; Owner: -
--

CREATE TABLE semantic.ordinary_link_delivery (
    partition_no integer NOT NULL,
    origin_epoch integer NOT NULL,
    origin_position bigint NOT NULL,
    envelope_id uuid NOT NULL,
    page_key text NOT NULL,
    receiver_partition integer NOT NULL,
    receiver_epoch integer NOT NULL,
    receiver_position bigint,
    receiver_transaction_id uuid NOT NULL,
    holder_original_v1 uuid,
    holder_through bigint,
    holder_key bigint,
    CONSTRAINT ordinary_link_delivery_kind CHECK ((((receiver_position IS NOT NULL) AND (holder_original_v1 IS NULL) AND (holder_through IS NULL) AND (holder_key IS NULL)) OR ((receiver_position IS NULL) AND (holder_original_v1 IS NOT NULL) AND (holder_through IS NOT NULL) AND (holder_key IS NOT NULL) AND (receiver_partition = partition_no) AND (receiver_epoch = origin_epoch) AND (holder_through >= origin_position) AND (receiver_transaction_id <> holder_original_v1) AND (page_key ~ '^out:[0-9]+:0$'::text)))),
    CONSTRAINT ordinary_link_delivery_origin_epoch_check CHECK ((origin_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_origin_position_check CHECK ((origin_position > 0)),
    CONSTRAINT ordinary_link_delivery_page_key_check CHECK (((page_key = 'complete'::text) OR (page_key ~ '^(in|out):[0-9]+:[0-9]+$'::text))),
    CONSTRAINT ordinary_link_delivery_partition_no_check CHECK (((partition_no >= 0) AND (partition_no <= 4095))),
    CONSTRAINT ordinary_link_delivery_receiver_epoch_check CHECK ((receiver_epoch > 0)),
    CONSTRAINT ordinary_link_delivery_receiver_partition_check CHECK (((receiver_partition >= 0) AND (receiver_partition <= 4095))),
    CONSTRAINT ordinary_link_delivery_receiver_position_check CHECK ((receiver_position > 0))
);

CREATE OR REPLACE FUNCTION semantic.enroll_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  xid_now text := pg_current_xact_id()::text;
  terminal record;
BEGIN
  -- The packet was assembled from these actual native keys and receipt
  -- in this transaction. A mixed delivery must use ordinary admission.
  SELECT p.position,p.account_id,p.transaction_id,p.partition_no,p.images INTO terminal
    FROM semantic.erasure_original p JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
    WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.original_transaction_id
      AND c.epoch=NEW.original_epoch AND p.position=NEW.source_position AND p.xmin::text=xid_now;
  IF FOUND THEN
    IF EXISTS (SELECT FROM semantic.erasure_source_role s WHERE s.partition_no=NEW.partition_no
               AND s.transaction_id=NEW.original_transaction_id AND (s.account_id,s.role)<>(terminal.account_id,'operator'))
       OR EXISTS (SELECT FROM unnest(terminal.images) f JOIN semantic.erasure_copy_role r
           ON (r.partition_no,r.store,r.record_key,r.transaction_id)=
              (NEW.partition_no,f.store,f.record_key,NEW.original_transaction_id))
       THEN RAISE EXCEPTION 'Native Semantic original roles changed during capture' USING ERRCODE='23514'; END IF;
    IF EXISTS (SELECT FROM semantic.erasure_locator l
        WHERE l.partition_no=NEW.partition_no AND l.delivery_position=NEW.source_position)
       OR EXISTS (SELECT FROM semantic.erasure_home h
        WHERE h.partition_no=NEW.partition_no AND h.account_id=terminal.account_id) THEN RETURN NULL; END IF;
    SELECT f.store,f.record_key INTO NEW.after_store,NEW.after_key
      FROM unnest(terminal.images) f ORDER BY f.store DESC,f.record_key DESC LIMIT 1;
    NEW.after_role:=CASE WHEN NEW.after_store='write_basis' THEN 'actor' ELSE 'operator' END;
    NEW.after_account:=terminal.account_id;
    RETURN NEW;
  END IF;

  RETURN NULL;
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
    IF EXISTS (SELECT FROM semantic.erasure_original o CROSS JOIN LATERAL unnest(o.images) f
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
BEGIN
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
    LIMIT 12
  )
  SELECT array_agg(ROW(a.store,a.record_key,a.slot_id,a.candidate_id,NULL,a.release)::semantic.original_role_image)
    INTO items FROM artifacts a;
  IF cardinality(items)>11
     OR EXISTS (SELECT FROM semantic.candidate c WHERE (c.route,c.subject_id)=(head.route,head.item))
     OR EXISTS (SELECT FROM unnest(items) f JOIN semantic.erasure_copy_role r
                ON (r.partition_no,r.store,r.record_key,r.transaction_id)=(p_home,f.store,f.record_key,p_tx))
     THEN RETURN NULL; END IF;

  INSERT INTO semantic.erasure_provenance(partition_no,transaction_id) VALUES (p_home,p_tx)
    ON CONFLICT DO NOTHING RETURNING record_key INTO basis_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  items:=array_append(items,ROW('write_basis',basis_key,NULL,NULL,NULL,NULL)::semantic.original_role_image);
  NEW.account_id:=head.actor;
  NEW.position:=head.position;
  NEW.subject_id:=head.item;
  NEW.terminal:=head.terminal;
  NEW.identity_epoch:=head.identity_epoch;
  NEW.images:=items;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.original_role_records(p semantic.erasure_original) RETURNS TABLE(partition_no integer, account_id uuid, role text, store text, record_key bigint, delivery_position bigint, source_transaction_id uuid, source_position bigint, native_present boolean, original uuid, previous_terminal uuid, identity_epoch bigint, slot_id uuid, candidate_id uuid, property text, release text)
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
  SELECT p.partition_no,p.account_id,r.role,f.store,f.record_key,p.position,p.transaction_id,p.position,
    true, CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.subject_id END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.terminal END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.identity_epoch END,
    f.slot_id,f.candidate_id,f.property,f.release
  FROM unnest(p.images) f CROSS JOIN (VALUES ('actor'),('operator')) r(role)
  WHERE f.store<>'write_basis' OR r.role='actor'
$$;

DROP FUNCTION semantic.original_expansion_cost(semantic.erasure_original,semantic.erasure_original);
ALTER TABLE semantic.erasure_original DROP COLUMN continuation;
