-- migrate:up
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

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.capture_original_roles() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  p_home integer:=NEW.partition_no;
  p_tx uuid:=NEW.transaction_id;
  xid_now text := pg_current_xact_id()::text;
  head record;
  items semantic.original_role_image[];
  basis_key bigint;
BEGIN
  SELECT b.principal_id AS actor,s.subject_id AS item,s.route,c.position,
         s.erasure_key AS subject_key,r.erasure_key AS revision_key,r.release,
         m.terminal,m.epoch AS identity_epoch,m.erasure_key AS mapping_key,
         g.erasure_key AS gate_key,ss.erasure_key AS set_key INTO head
    FROM semantic.erasure_source_commit c
    JOIN core.partition h ON (h.partition_no,h.epoch,h.position)=(c.partition_no,c.epoch,c.position)
    JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(c.partition_no,c.transaction_id)
    JOIN core.receipt receipt ON (receipt.partition_no,receipt.principal_kind,receipt.principal_id,receipt.command_kind,receipt.idempotency_key)=
      (c.partition_no,'account',b.principal_id,'subject.create',current_setting('semantic.birth_receipt',true))
    JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq)=(c.partition_no,c.position,0)
    JOIN semantic.subject s ON s.subject_id=o.subject::uuid AND s.route=
      get_byte(uuid_send(o.subject::uuid),10)*256+get_byte(uuid_send(o.subject::uuid),11)
    JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
    JOIN semantic.identity_epoch_mapping m ON (m.route,m.original)=(s.route,s.subject_id)
    JOIN semantic.identity_epoch_home_gate g ON (g.route,g.destination,g.original)=(s.route,s.subject_id,s.subject_id)
    JOIN semantic.record_source_set ss ON (ss.partition_no,ss.transaction_id)=(c.partition_no,c.transaction_id)
   WHERE (c.partition_no,c.transaction_id)=(p_home,p_tx)
     AND h.write_state='active' AND (b.epoch,b.position)=(c.epoch,c.position)
     AND b.principal_kind='account' AND b.requested_by IS NULL
     AND b.principal_id NOT IN ('00000000-0000-0000-0000-000000000000','00000000-0000-8000-8000-000000000001')
     AND (receipt.transaction_id,receipt.epoch,receipt.position,receipt.payload_state)=(p_tx,c.epoch,c.position,'present')
     AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
     AND s.route/16=p_home AND s.recorded_transaction_id=p_tx AND r.recorded_transaction_id=p_tx AND r.kind='create'
     AND g.recorded_transaction_id=p_tx AND m.recorded_transaction_id=p_tx
     AND m.terminal=s.subject_id AND g.terminal=s.subject_id AND m.epoch=g.epoch
     AND ss.sealed AND ss.native_xid=xid_now AND ss.members<=6
     AND c.xmin::text=xid_now AND h.xmin::text=xid_now AND b.xmin::text=xid_now
     AND receipt.xmin::text=xid_now AND o.xmin::text=xid_now AND s.xmin::text=xid_now
     AND r.xmin::text=xid_now AND m.xmin::text=xid_now AND g.xmin::text=xid_now
     AND NOT EXISTS (SELECT FROM semantic.erasure_source_seal WHERE partition_no=p_home AND account_id=b.principal_id)
     AND NOT EXISTS (SELECT FROM semantic.erasure_home WHERE partition_no=p_home AND account_id=b.principal_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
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
