-- migrate:up
ALTER TABLE semantic.erasure_delivery
  ADD COLUMN original_transaction_id uuid,
  ADD COLUMN original_epoch integer,
  ADD CONSTRAINT erasure_delivery_original CHECK (
    (original_transaction_id IS NULL AND original_epoch IS NULL)
    OR (original_transaction_id IS NOT NULL AND original_epoch IS NOT NULL AND original_epoch>0 AND complete)
  );

-- The actor sweep closes the local role directory before it passes this home.
-- An original entirely enrolled in that directory has no foreign copy to deliver.
-- Never infer this from an empty page, caller-supplied account or event name.
CREATE FUNCTION semantic.enroll_original_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  xid_now text := pg_current_xact_id()::text;
  actor uuid;
  item uuid;
  terminal record;
BEGIN
  SELECT b.principal_id,s.subject_id INTO actor,item
    FROM semantic.erasure_source_commit c
    JOIN core.partition h ON (h.partition_no,h.epoch,h.position)=(c.partition_no,c.epoch,c.position)
    JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(c.partition_no,c.transaction_id)
    JOIN core.receipt r ON (r.partition_no,r.principal_kind,r.principal_id,r.command_kind,r.idempotency_key)=
      (c.partition_no,'account',b.principal_id,'subject.create',current_setting('semantic.birth_receipt',true))
    JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq)=(c.partition_no,c.position,0)
    JOIN semantic.subject s ON s.subject_id=o.subject::uuid AND s.route=
      get_byte(uuid_send(o.subject::uuid),10)*256+get_byte(uuid_send(o.subject::uuid),11)
    JOIN semantic.record_source_set ss ON (ss.partition_no,ss.transaction_id)=(c.partition_no,c.transaction_id)
   WHERE (c.partition_no,c.transaction_id,c.epoch,c.position)=
           (NEW.partition_no,NEW.original_transaction_id,NEW.original_epoch,NEW.source_position)
     AND h.write_state='active' AND (b.epoch,b.position)=(c.epoch,c.position)
     AND b.principal_kind='account' AND b.requested_by IS NULL
     AND (r.transaction_id,r.epoch,r.position,r.payload_state)=(c.transaction_id,c.epoch,c.position,'present')
     AND (o.epoch,o.type,o.payload_state)=(c.epoch,'com.rezics.subject.created.v1','present')
     AND s.route/16=c.partition_no AND s.recorded_transaction_id=c.transaction_id
     AND ss.sealed AND ss.native_xid=xid_now
     AND c.xmin::text=xid_now AND h.xmin::text=xid_now AND b.xmin::text=xid_now
     AND r.xmin::text=xid_now AND o.xmin::text=xid_now AND s.xmin::text=xid_now;
  IF NOT FOUND OR EXISTS (
    SELECT FROM semantic.erasure_source_seal WHERE partition_no=NEW.partition_no AND account_id=actor
  ) OR EXISTS (
    SELECT FROM semantic.erasure_home WHERE partition_no=NEW.partition_no AND account_id=actor
  ) THEN RETURN NULL; END IF;

  -- One bounded, ordered delivery page plus a sentinel. Check every role's
  -- immutable image, including the independently enrolled write basis.
  WITH page AS MATERIALIZED (
    SELECT l.*,l.xmin::text AS native_xid
    FROM semantic.erasure_locator l
    WHERE l.partition_no=NEW.partition_no AND l.delivery_position=NEW.source_position
    ORDER BY l.store,l.record_key,l.account_id,l.role LIMIT 25
  ), covered AS (
    SELECT l.store,l.record_key,l.role,
      (l.account_id=actor AND l.state='pending' AND l.native_xid=xid_now
       AND l.source_transaction_id=NEW.original_transaction_id AND l.source_position=NEW.source_position
       AND d.native_present AND d.xmin::text=xid_now
       AND CASE WHEN l.store IN ('write_basis','record_source_set') THEN d.original IS NULL
                ELSE d.original=item END) IS TRUE AS exact
    FROM page l LEFT JOIN semantic.erasure_source_record d
      ON (d.partition_no,d.account_id,d.store,d.record_key,d.role,d.delivery_position,d.origin_key)=
        (l.partition_no,l.account_id,l.store,l.record_key,l.role,l.delivery_position,
         NEW.original_transaction_id::text||'/'||NEW.source_position::text)
  ), keys AS (
    SELECT store,record_key,bool_and(exact) AS exact,array_agg(role ORDER BY role) AS roles
    FROM covered GROUP BY store,record_key
  )
  SELECT store,record_key,role INTO terminal FROM page
  WHERE (SELECT count(*) FROM page)<=24
    AND (SELECT count(*) FROM keys WHERE store IN
      ('subject','revision','record_source_set','identity_epoch_mapping','identity_epoch_home_gate','write_basis'))=6
    AND (SELECT count(DISTINCT store) FROM keys WHERE store NOT IN ('fact','record_source_set_member'))=6
    AND NOT EXISTS (
      SELECT FROM keys WHERE NOT exact OR store NOT IN
        ('subject','revision','record_source_set','identity_epoch_mapping','identity_epoch_home_gate',
         'fact','record_source_set_member','write_basis')
      OR roles<>CASE WHEN store='write_basis' THEN ARRAY['actor'] ELSE ARRAY['actor','operator'] END
    )
  ORDER BY store DESC,record_key DESC,account_id DESC,role DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  NEW.after_store:=terminal.store;
  NEW.after_key:=terminal.record_key;
  NEW.after_account:=actor;
  NEW.after_role:=terminal.role;
  RETURN NEW;
END; $$;

CREATE TRIGGER erasure_delivery_original_proof BEFORE INSERT ON semantic.erasure_delivery
  FOR EACH ROW WHEN (NEW.original_transaction_id IS NOT NULL) EXECUTE FUNCTION semantic.enroll_original_delivery();

-- The seal follows the original writes, including every Source member. Their
-- deferred captures run first. A miss leaves delivery to the ordinary effect.
CREATE FUNCTION semantic.try_original_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF nullif(current_setting('semantic.birth_receipt',true),'') IS NOT NULL THEN
    INSERT INTO semantic.erasure_delivery(partition_no,source_position,complete,original_transaction_id,original_epoch)
      SELECT partition_no,position,true,transaction_id,epoch FROM semantic.erasure_source_commit
      WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id
      ON CONFLICT (partition_no,source_position) DO NOTHING;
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
CREATE FUNCTION semantic.guard_original_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT FROM semantic.erasure_delivery WHERE partition_no=NEW.partition_no
        AND source_position=NEW.delivery_position AND original_transaction_id IS NOT NULL) THEN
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
