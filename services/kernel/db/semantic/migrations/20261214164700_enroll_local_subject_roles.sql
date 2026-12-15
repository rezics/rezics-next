-- migrate:up
ALTER TABLE semantic.erasure_delivery
  ADD COLUMN original_transaction_id uuid,
  ADD COLUMN original_epoch integer,
  ADD CONSTRAINT erasure_delivery_original CHECK (
    (original_transaction_id IS NULL AND original_epoch IS NULL)
    OR (original_transaction_id IS NOT NULL AND original_epoch IS NOT NULL AND original_epoch>0 AND complete)
  );

-- Store the common origin once. A native image carries no rendered content.
CREATE TYPE semantic.original_role_image AS (
  store text, record_key bigint, slot_id uuid, candidate_id uuid, property text, release text
);
CREATE TABLE semantic.erasure_original (
  partition_no integer NOT NULL,
  transaction_id uuid NOT NULL,
  account_id uuid NOT NULL,
  position bigint NOT NULL CHECK (position>0),
  subject_id uuid NOT NULL,
  terminal uuid NOT NULL,
  identity_epoch bigint NOT NULL,
  images semantic.original_role_image[] NOT NULL CHECK (cardinality(images) BETWEEN 6 AND 12),
  PRIMARY KEY(partition_no,transaction_id),
  FOREIGN KEY(partition_no,transaction_id) REFERENCES semantic.erasure_source_commit(partition_no,transaction_id)
);
CREATE INDEX erasure_original_actor ON semantic.erasure_original(partition_no,account_id,position);

-- Every covered artifact has exactly these two independent roles. Only the
-- writer owns the editorial basis. No choice here depends on mutable rows.
CREATE FUNCTION semantic.original_role_records(p semantic.erasure_original)
RETURNS TABLE (partition_no integer, account_id uuid, role text, store text, record_key bigint,
  delivery_position bigint, source_transaction_id uuid, source_position bigint,
  native_present boolean, original uuid, previous_terminal uuid, identity_epoch bigint,
  slot_id uuid, candidate_id uuid, property text, release text)
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT p.partition_no,p.account_id,r.role,f.store,f.record_key,p.position,p.transaction_id,p.position,
    true, CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.subject_id END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.terminal END,
    CASE WHEN f.store NOT IN ('record_source_set','write_basis') THEN p.identity_epoch END,
    f.slot_id,f.candidate_id,f.property,f.release
  FROM unnest(p.images) f CROSS JOIN (VALUES ('actor'),('operator')) r(role)
  WHERE f.store<>'write_basis' OR r.role='actor'
$$;

-- This runs from the native deferred role capture, after the executor
-- has recorded the authentic receipt, origin, position and assignment.
CREATE FUNCTION semantic.capture_original_roles() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER capture_original_roles BEFORE INSERT ON semantic.erasure_original
  FOR EACH ROW EXECUTE FUNCTION semantic.capture_original_roles();
CREATE TRIGGER erasure_original_immutable BEFORE UPDATE ON semantic.erasure_original
  FOR EACH ROW EXECUTE FUNCTION semantic.prevent_revision_mutation();

-- Publishing a replacement never destroys a frozen role. Expand once, in
-- the owning home, before any actor cleanup or on a failed original proof.
CREATE FUNCTION semantic.expand_original_roles(p_home integer, p_tx uuid, p_actor uuid)
RETURNS TABLE(roles integer, bytes integer) LANGUAGE plpgsql AS $$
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

-- Never retire a packet on a partial copy. A newer current locator wins,
-- while the immutable source preserves the original's independent identity.
CREATE FUNCTION semantic.require_expanded_original() RETURNS trigger LANGUAGE plpgsql AS $$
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
CREATE TRIGGER erasure_original_expanded BEFORE DELETE ON semantic.erasure_original
  FOR EACH ROW EXECUTE FUNCTION semantic.require_expanded_original();

CREATE FUNCTION semantic.guard_pending_originals() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_original p
             WHERE p.partition_no=NEW.partition_no AND p.account_id=NEW.account_id)
    THEN RAISE EXCEPTION 'Semantic Source has pending originals' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER erasure_seal_requires_expansion BEFORE INSERT ON semantic.erasure_source_seal
  FOR EACH ROW EXECUTE FUNCTION semantic.guard_pending_originals();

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

CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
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

-- The actor sweep closes the local role directory before it passes this home.
-- An original entirely enrolled in that directory has no foreign copy to deliver.
-- Never infer this from an empty page, caller-supplied account or event name.
CREATE FUNCTION semantic.enroll_original_delivery() RETURNS trigger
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

CREATE TRIGGER erasure_delivery_original_proof BEFORE INSERT ON semantic.erasure_delivery
  FOR EACH ROW WHEN (NEW.original_transaction_id IS NOT NULL) EXECUTE FUNCTION semantic.enroll_original_delivery();

-- The seal follows the original writes, including every Source member. Their
-- deferred captures run first. A miss leaves delivery to the ordinary effect.
CREATE FUNCTION semantic.try_original_delivery() RETURNS trigger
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

CREATE CONSTRAINT TRIGGER erasure_delivery_on_original AFTER UPDATE OF sealed ON semantic.record_source_set
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (NEW.sealed AND NOT OLD.sealed)
  EXECUTE FUNCTION semantic.try_original_delivery();

CREATE TRIGGER erasure_delivery_original_immutable BEFORE UPDATE ON semantic.erasure_delivery
  FOR EACH ROW WHEN (OLD.original_transaction_id IS NOT NULL OR NEW.original_transaction_id IS NOT NULL)
  EXECUTE FUNCTION semantic.prevent_revision_mutation();
CREATE TRIGGER erasure_delivery_original_permanent BEFORE DELETE ON semantic.erasure_delivery
  FOR EACH ROW WHEN (OLD.original_transaction_id IS NOT NULL) EXECUTE FUNCTION semantic.prevent_revision_mutation();

-- A later replacement has its own delivery position. A new role must never
-- attach to a terminal original, even from a subsequent deferred trigger.
CREATE FUNCTION semantic.guard_original_delivery() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_delivery WHERE partition_no=NEW.partition_no
        AND source_position=NEW.delivery_position AND original_transaction_id IS NOT NULL) THEN
    -- Promotion materializes only a role already retained on that exact
    -- immutable original. No new role or newer position can use this path.
    IF EXISTS (SELECT FROM semantic.erasure_original p
          CROSS JOIN LATERAL semantic.original_role_records(p) r
          WHERE p.partition_no=NEW.partition_no AND p.transaction_id=NEW.source_transaction_id
            AND (r.store,r.record_key,r.account_id,r.role,r.source_position,r.delivery_position)=
                (NEW.store,NEW.record_key,NEW.account_id,NEW.role,NEW.source_position,NEW.delivery_position)) THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Cannot extend an enrolled Semantic original' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER erasure_locator_original_closed AFTER INSERT OR UPDATE OF source_transaction_id,source_position,delivery_position
  ON semantic.erasure_locator FOR EACH ROW EXECUTE FUNCTION semantic.guard_original_delivery();

-- migrate:down
DROP TRIGGER erasure_locator_original_closed ON semantic.erasure_locator;
DROP FUNCTION semantic.guard_original_delivery();
DROP TRIGGER erasure_delivery_original_permanent ON semantic.erasure_delivery;
DROP TRIGGER erasure_delivery_original_immutable ON semantic.erasure_delivery;
DROP TRIGGER erasure_delivery_on_original ON semantic.record_source_set;
DROP FUNCTION semantic.try_original_delivery();
DROP TRIGGER erasure_delivery_original_proof ON semantic.erasure_delivery;
DROP FUNCTION semantic.enroll_original_delivery();
ALTER TABLE semantic.erasure_delivery DROP COLUMN original_transaction_id, DROP COLUMN original_epoch;

DO $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_original) THEN
    RAISE EXCEPTION 'Expand pending Semantic originals before removing packet storage';
  END IF;
END; $$;
CREATE OR REPLACE FUNCTION semantic.capture_record_source_set_erasure() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE source_row record; role_row record; native_route integer;
BEGIN
 PERFORM semantic.capture_erasure_roles(NEW.partition_no,TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id);
 IF TG_TABLE_NAME='record_source_set_member' THEN
  native_route:=(get_byte(uuid_send(NEW.subject_id),10)*256+get_byte(uuid_send(NEW.subject_id),11));
  FOR source_row IN
   SELECT 'candidate' store,c.erasure_key FROM semantic.candidate c WHERE c.route=native_route
    AND c.subject_id=NEW.subject_id AND c.candidate_id=NEW.candidate_id AND c.revision=NEW.source_revision
   UNION ALL
   SELECT 'fact',f.erasure_key FROM semantic.fact f JOIN semantic.revision r
    ON r.route=f.route AND r.subject_id=f.subject_id AND r.recorded_transaction_id=f.recorded_transaction_id
   WHERE f.route=native_route AND f.subject_id=NEW.subject_id AND r.revision=NEW.source_revision
    AND ((NEW.kind='contribution' AND f.statement_id=NEW.candidate_id) OR
      (NEW.kind='terms' AND f.language=NEW.language AND f.kind=CASE NEW.field
        WHEN 'labels' THEN 'label' WHEN 'descriptions' THEN 'description' ELSE 'alias' END))
  LOOP
   FOR role_row IN SELECT account_id,role FROM semantic.erasure_locator WHERE partition_no=NEW.partition_no
    AND store=source_row.store AND record_key=source_row.erasure_key LOOP
    PERFORM semantic.record_erasure_locator(NEW.partition_no,role_row.account_id,role_row.role,
      TG_TABLE_NAME,NEW.erasure_key,NEW.transaction_id,NULL);
   END LOOP;
  END LOOP;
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
DROP TRIGGER erasure_seal_requires_expansion ON semantic.erasure_source_seal;
DROP FUNCTION semantic.guard_pending_originals();
DROP FUNCTION semantic.original_role_records(semantic.erasure_original);
DROP TABLE semantic.erasure_original;
DROP FUNCTION semantic.require_expanded_original();
DROP FUNCTION semantic.expand_original_roles(integer,uuid,uuid);
DROP FUNCTION semantic.capture_original_roles();
DROP TYPE semantic.original_role_image;
