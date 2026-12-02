-- migrate:up
LOCK TABLE core.partition, semantic.identity_epoch_control, semantic.identity_epoch_group, semantic.redirect
  IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE semantic.identity_home ADD COLUMN birth_revision bigint NOT NULL DEFAULT 0 CHECK (birth_revision>=0),
  ADD COLUMN birth_xid xid8;
CREATE INDEX identity_home_birth_transaction ON semantic.identity_home (birth_xid) WHERE birth_xid IS NOT NULL;
-- A reinstall replaces the birth vector even when the logical home versions survive the fold.
UPDATE semantic.identity_basis_shard SET read_lineage=gen_random_uuid();

CREATE OR REPLACE FUNCTION semantic.capture_identity_basis_effect() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_home integer;
  new_home integer;
  old_pending integer := 0;
  new_pending integer := 0;
  changed boolean := true;
BEGIN
  IF TG_TABLE_NAME='identity_epoch_group' AND TG_OP='INSERT' THEN
    IF semantic.identity_basis_birth(NEW) THEN
      UPDATE semantic.identity_home SET birth_revision=birth_revision+1,birth_xid=pg_current_xact_id()
      WHERE partition_no=NEW.partition_no;
      IF NOT FOUND THEN RAISE EXCEPTION 'Missing identity home for certified birth'; END IF;
      RETURN NULL;
    END IF;
  END IF;
  IF TG_TABLE_NAME='redirect' THEN
    old_home := OLD.route/16;
    new_home := NEW.route/16;
  ELSIF TG_TABLE_NAME='identity_epoch_group' THEN
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    old_pending := (OLD.pending_job IS NOT NULL)::integer;
    new_pending := (NEW.pending_job IS NOT NULL)::integer;
    changed := (OLD.partition_no,OLD.terminal,OLD.generation,OLD.version,OLD.published_epoch,OLD.owner_epoch,OLD.ready,OLD.observed_count)
      IS DISTINCT FROM (NEW.partition_no,NEW.terminal,NEW.generation,NEW.version,NEW.published_epoch,NEW.owner_epoch,NEW.ready,NEW.observed_count);
  ELSE
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET control_epoch=NULL,control_pending=false WHERE partition_no=old_home;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET control_epoch=NEW.published_epoch,control_pending=NEW.pending_job IS NOT NULL
      WHERE partition_no=new_home;
    END IF;
    RETURN NULL;
  END IF;

  IF changed OR old_pending<>new_pending OR old_home IS DISTINCT FROM new_home THEN
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET generation=generation+1,group_pending=group_pending-old_pending
      WHERE partition_no=old_home;
      old_pending := 0;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET generation=generation+changed::integer,
        group_pending=group_pending+new_pending-old_pending WHERE partition_no=new_home;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER identity_basis_group_insert AFTER INSERT ON semantic.identity_epoch_group
  FOR EACH ROW EXECUTE FUNCTION semantic.capture_identity_basis_effect();
ALTER TABLE semantic.identity_epoch_group ENABLE ALWAYS TRIGGER identity_basis_group_insert;
CREATE OR REPLACE FUNCTION semantic.initialize_identity_birth(subject_route integer, subject uuid)
RETURNS TABLE(status text, source_transaction uuid) LANGUAGE plpgsql AS $$
DECLARE
  home integer := subject_route / 16;
  home_epoch integer;
  previous record;
  group_generation uuid;
  group_epoch bigint;
BEGIN
  SELECT s.recorded_transaction_id INTO source_transaction
  FROM semantic.subject s JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
  WHERE (s.route,s.subject_id)=(subject_route,subject) AND r.kind='create'
    AND s.recorded_transaction_id=r.recorded_transaction_id
    AND s.xmin::text=pg_current_xact_id()::text AND r.xmin::text=pg_current_xact_id()::text
    AND NOT EXISTS(SELECT 1 FROM semantic.revision later
      WHERE (later.route,later.subject_id)=(subject_route,subject) AND later.revision>1)
    AND NOT EXISTS(SELECT 1 FROM semantic.redirect d WHERE (d.route,d.subject_id)=(subject_route,subject));
  IF NOT FOUND THEN status:='missing'; RETURN NEXT; RETURN; END IF;

  SELECT p.epoch INTO home_epoch FROM core.partition p WHERE p.partition_no=home AND p.write_state='active';
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  SELECT m.terminal,m.owner_epoch,m.epoch,m.origin,m.recorded_transaction_id,
    g.recorded_transaction_id AS gate_transaction,g.pending_job,g.pending_epoch INTO previous
  FROM semantic.identity_epoch_mapping m LEFT JOIN semantic.identity_epoch_home_gate g
    ON (g.route,g.destination,g.original)=(m.route,m.original,m.original)
  WHERE (m.route,m.original)=(subject_route,subject);
  IF FOUND THEN
    status:=CASE WHEN previous.terminal=subject AND previous.owner_epoch=home_epoch AND previous.epoch>0
      AND previous.origin='creation' AND previous.recorded_transaction_id=source_transaction
      AND previous.gate_transaction=source_transaction AND previous.pending_job IS NULL AND previous.pending_epoch IS NULL
      THEN 'existing' ELSE 'conflict' END;
    RETURN NEXT; RETURN;
  END IF;

  group_generation := gen_random_uuid();
  group_epoch := 1;
  INSERT INTO semantic.identity_epoch_mapping
    (route,original,terminal,epoch,origin,recorded_transaction_id,control_partition,control_group,owner_epoch,source_revision)
    VALUES(subject_route,subject,subject,group_epoch,'creation',source_transaction,home,subject,home_epoch,
      (SELECT d.revision FROM semantic.identity_epoch_dirty d WHERE (d.route,d.original)=(subject_route,subject)));
  INSERT INTO semantic.identity_epoch_home_gate(route,destination,original,terminal,epoch,recorded_transaction_id)
    VALUES(subject_route,subject,subject,subject,group_epoch,source_transaction);
  INSERT INTO semantic.identity_epoch_original(partition_no,generation,original,terminal,source_partition,source_generation,present)
    VALUES(home,group_generation,subject,subject,home,0,true);
  UPDATE semantic.identity_epoch_dirty d SET captured_revision=d.revision WHERE (d.route,d.original)=(subject_route,subject);
  INSERT INTO semantic.identity_epoch_group
    (partition_no,terminal,observed_count,generation,ready,owner_epoch,published_epoch)
    VALUES(home,subject,1,group_generation,true,home_epoch,group_epoch);
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  status:='created'; RETURN NEXT;
END $$;

CREATE FUNCTION semantic.invalidate_identity_home_birth_inventory() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE semantic.identity_basis_shard SET read_lineage=gen_random_uuid();
  RETURN NULL;
END $$;
CREATE TRIGGER identity_home_birth_inventory_delete AFTER DELETE ON semantic.identity_home
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_identity_home_birth_inventory();
CREATE TRIGGER identity_home_birth_inventory_truncate AFTER TRUNCATE ON semantic.identity_home
  FOR EACH STATEMENT EXECUTE FUNCTION semantic.invalidate_identity_home_birth_inventory();
ALTER TABLE semantic.identity_home ENABLE ALWAYS TRIGGER identity_home_birth_inventory_delete;
ALTER TABLE semantic.identity_home ENABLE ALWAYS TRIGGER identity_home_birth_inventory_truncate;

-- migrate:down
LOCK TABLE core.partition, semantic.identity_epoch_control, semantic.identity_epoch_group, semantic.redirect
  IN SHARE ROW EXCLUSIVE MODE;

DROP TRIGGER identity_home_birth_inventory_delete ON semantic.identity_home;
DROP TRIGGER identity_home_birth_inventory_truncate ON semantic.identity_home;
DROP FUNCTION semantic.invalidate_identity_home_birth_inventory();

-- Keep the existing home version monotone if the native representation is rolled back.
UPDATE semantic.identity_home SET generation=generation+birth_revision WHERE birth_revision<>0;
DROP INDEX semantic.identity_home_birth_transaction;
ALTER TABLE semantic.identity_home DROP COLUMN birth_xid, DROP COLUMN birth_revision;

CREATE OR REPLACE FUNCTION semantic.capture_identity_basis_effect() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_home integer;
  new_home integer;
  old_pending integer := 0;
  new_pending integer := 0;
  changed boolean := true;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    old_home := OLD.route/16;
    new_home := NEW.route/16;
  ELSIF TG_TABLE_NAME='identity_epoch_group' THEN
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    old_pending := (OLD.pending_job IS NOT NULL)::integer;
    new_pending := (NEW.pending_job IS NOT NULL)::integer;
    changed := (OLD.partition_no,OLD.terminal,OLD.generation,OLD.version,OLD.published_epoch,OLD.owner_epoch,OLD.ready,OLD.observed_count)
      IS DISTINCT FROM (NEW.partition_no,NEW.terminal,NEW.generation,NEW.version,NEW.published_epoch,NEW.owner_epoch,NEW.ready,NEW.observed_count);
  ELSE
    old_home := OLD.partition_no;
    new_home := NEW.partition_no;
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET control_epoch=NULL,control_pending=false WHERE partition_no=old_home;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET control_epoch=NEW.published_epoch,control_pending=NEW.pending_job IS NOT NULL
      WHERE partition_no=new_home;
    END IF;
    RETURN NULL;
  END IF;

  IF changed OR old_pending<>new_pending OR old_home IS DISTINCT FROM new_home THEN
    IF old_home IS NOT NULL AND old_home IS DISTINCT FROM new_home THEN
      UPDATE semantic.identity_home SET generation=generation+1,group_pending=group_pending-old_pending
      WHERE partition_no=old_home;
      old_pending := 0;
    END IF;
    IF new_home IS NOT NULL THEN
      UPDATE semantic.identity_home SET generation=generation+changed::integer,
        group_pending=group_pending+new_pending-old_pending WHERE partition_no=new_home;
    END IF;
  END IF;
  RETURN NULL;
END;
$$;
CREATE OR REPLACE TRIGGER identity_basis_group_insert AFTER INSERT ON semantic.identity_epoch_group
  FOR EACH ROW WHEN (NOT semantic.identity_basis_birth(NEW)) EXECUTE FUNCTION semantic.capture_identity_basis_effect();
ALTER TABLE semantic.identity_epoch_group ENABLE ALWAYS TRIGGER identity_basis_group_insert;

CREATE OR REPLACE FUNCTION semantic.initialize_identity_birth(subject_route integer, subject uuid)
RETURNS TABLE(status text, source_transaction uuid) LANGUAGE plpgsql AS $$
DECLARE
  home integer := subject_route / 16;
  home_epoch integer;
  previous record;
  group_generation uuid;
  group_epoch bigint;
BEGIN
  SELECT s.recorded_transaction_id INTO source_transaction
  FROM semantic.subject s JOIN semantic.revision r ON (r.route,r.subject_id,r.revision)=(s.route,s.subject_id,1)
  WHERE (s.route,s.subject_id)=(subject_route,subject) AND r.kind='create'
    AND s.recorded_transaction_id=r.recorded_transaction_id
    AND s.xmin::text=pg_current_xact_id()::text AND r.xmin::text=pg_current_xact_id()::text
    AND NOT EXISTS(SELECT 1 FROM semantic.revision later
      WHERE (later.route,later.subject_id)=(subject_route,subject) AND later.revision>1)
    AND NOT EXISTS(SELECT 1 FROM semantic.redirect d WHERE (d.route,d.subject_id)=(subject_route,subject));
  IF NOT FOUND THEN status:='missing'; RETURN NEXT; RETURN; END IF;

  SELECT p.epoch INTO home_epoch FROM core.partition p WHERE p.partition_no=home AND p.write_state='active';
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  SELECT m.terminal,m.owner_epoch,m.epoch,m.origin,m.recorded_transaction_id,
    g.recorded_transaction_id AS gate_transaction,g.pending_job,g.pending_epoch INTO previous
  FROM semantic.identity_epoch_mapping m LEFT JOIN semantic.identity_epoch_home_gate g
    ON (g.route,g.destination,g.original)=(m.route,m.original,m.original)
  WHERE (m.route,m.original)=(subject_route,subject);
  IF FOUND THEN
    status:=CASE WHEN previous.terminal=subject AND previous.owner_epoch=home_epoch AND previous.epoch>0
      AND previous.origin='creation' AND previous.recorded_transaction_id=source_transaction
      AND previous.gate_transaction=source_transaction AND previous.pending_job IS NULL AND previous.pending_epoch IS NULL
      THEN 'existing' ELSE 'conflict' END;
    RETURN NEXT; RETURN;
  END IF;

  INSERT INTO semantic.identity_epoch_group(partition_no,terminal,observed_count,generation,ready,owner_epoch)
    VALUES(home,subject,1,gen_random_uuid(),true,home_epoch) RETURNING generation,published_epoch INTO group_generation,group_epoch;
  IF NOT FOUND THEN status:='unavailable'; RETURN NEXT; RETURN; END IF;
  INSERT INTO semantic.identity_epoch_mapping
    (route,original,terminal,epoch,origin,recorded_transaction_id,control_partition,control_group,owner_epoch,source_revision)
    VALUES(subject_route,subject,subject,group_epoch,'creation',source_transaction,home,subject,home_epoch,
      (SELECT d.revision FROM semantic.identity_epoch_dirty d WHERE (d.route,d.original)=(subject_route,subject)));
  INSERT INTO semantic.identity_epoch_home_gate(route,destination,original,terminal,epoch,recorded_transaction_id)
    VALUES(subject_route,subject,subject,subject,group_epoch,source_transaction);
  INSERT INTO semantic.identity_epoch_original(partition_no,generation,original,terminal,source_partition,source_generation,present)
    VALUES(home,group_generation,subject,subject,home,0,true);
  UPDATE semantic.identity_epoch_dirty d SET captured_revision=d.revision WHERE (d.route,d.original)=(subject_route,subject);
  -- Only this branch inserted a new self group and all four of its native birth records.
  -- Its single structural pulse is part of this transaction. Every other pulse remains.
  UPDATE semantic.identity_basis_shard SET structural_revision=structural_revision-1
  WHERE shard=home%64 AND xmin::text=pg_current_xact_id()::text AND structural_revision>0;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing fresh identity group revision'; END IF;
  status:='created'; RETURN NEXT;
END $$;
