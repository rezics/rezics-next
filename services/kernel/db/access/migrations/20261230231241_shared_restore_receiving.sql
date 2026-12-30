-- migrate:up
-- The independent recovery operator owns the evidence tables, outside both application schemas.
-- Keep these functions security invoker. No ordinary registration, invalidation or read needs access.
CREATE FUNCTION access.auth_restore_incarnation() RETURNS uuid
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE image uuid;
BEGIN
 IF (SELECT count(*) FROM pg_catalog.pg_database d JOIN pg_catalog.pg_namespace n ON n.nspowner=d.datdba
     JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relowner=d.datdba
     WHERE d.datname=current_database() AND pg_get_userbyid(d.datdba)=current_user
       AND n.nspname='restore_operations' AND c.relkind='r' AND c.relpersistence='p'
       AND c.relname IN ('incarnation','auth_receiver','auth_receiver_partition','auth_receiver_custody')
       AND NOT EXISTS(SELECT 1 FROM aclexplode(n.nspacl) WHERE grantee<>d.datdba)
       AND NOT EXISTS(SELECT 1 FROM aclexplode(c.relacl) WHERE grantee<>d.datdba)
       AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) acl
                      WHERE a.attrelid=c.oid AND acl.grantee<>d.datdba))<>4 THEN
   RETURN NULL;
 END IF;
 SELECT incarnation INTO image FROM ONLY restore_operations.incarnation WHERE singleton FOR SHARE;
 RETURN image;
END $$;

CREATE OR REPLACE FUNCTION access.auth_receiving_control_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE image uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth receiving control is permanent'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.state<>'owner-unavailable' OR NEW.revision<>1 OR NEW.database_identity IS NOT NULL
    OR NEW.receiving_incarnation IS NOT NULL OR NEW.restore_generation IS NOT NULL
    OR NEW.owner_installation IS NOT NULL OR NEW.writer_fence IS NOT NULL THEN
   RAISE EXCEPTION 'Auth receiving registration cannot install physical ownership';
  END IF;
 ELSE
  IF (NEW.partition_no,NEW.source_generation,NEW.source_epoch,NEW.source_owner)
    IS DISTINCT FROM (OLD.partition_no,OLD.source_generation,OLD.source_epoch,OLD.source_owner)
    OR NEW.revision<>OLD.revision+1 THEN
   RAISE EXCEPTION 'Auth receiving transition must preserve Source and advance its fence';
  END IF;
  IF NEW.state='active' THEN
   image:=access.auth_restore_incarnation();
   IF image IS NULL OR OLD.state<>'quarantined' OR OLD.requested_restore IS NULL
     OR NEW.requested_restore IS DISTINCT FROM OLD.requested_restore
     OR NEW.restore_generation IS DISTINCT FROM OLD.requested_restore
     OR NEW.receiving_incarnation IS DISTINCT FROM NEW.restore_generation THEN
    RAISE EXCEPTION 'Auth original physical-owner installation unavailable';
   END IF;
   PERFORM 1 FROM restore_operations.auth_receiver_partition r
    JOIN restore_operations.auth_receiver i USING(generation)
    JOIN access.auth_erasure_source s USING(partition_no)
    JOIN core.partition p USING(partition_no)
   WHERE r.partition_no=NEW.partition_no AND r.control_revision=NEW.revision
     AND r.receipt_xid=pg_current_xact_id() AND i.access_incarnation=image
     AND i.generation::text=NEW.restore_generation AND i.database_identity=NEW.database_identity
     AND i.owner_installation=NEW.owner_installation AND i.writer_fence=NEW.writer_fence
     AND (r.source_generation,r.source_epoch,r.source_owner)=(NEW.source_generation,NEW.source_epoch,NEW.source_owner)
     AND (s.generation,s.source_epoch,s.source_owner)=(r.source_generation,r.source_epoch,r.source_owner)
     AND s.initialized AND p.write_state='active' AND p.epoch=s.source_epoch AND p.node=s.source_owner
   FOR SHARE OF p,s;
   IF NOT FOUND THEN RAISE EXCEPTION 'Auth original physical-owner installation unavailable'; END IF;
  ELSIF (NEW.database_identity,NEW.receiving_incarnation,NEW.restore_generation,NEW.owner_installation,NEW.writer_fence)
   IS DISTINCT FROM (OLD.database_identity,OLD.receiving_incarnation,OLD.restore_generation,OLD.owner_installation,OLD.writer_fence) THEN
   RAISE EXCEPTION 'Auth invalidation cannot install physical ownership';
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION access.auth_receiving_obligation_guard() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE image uuid;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Auth receiving obligation is permanent'; END IF;
 IF TG_OP='INSERT' THEN
  IF NEW.custody_revision IS NOT NULL OR NEW.physical_closure IS NOT NULL OR NEW.receiving_closure IS NOT NULL THEN
   RAISE EXCEPTION 'Auth receiving registration cannot assert physical custody';
  END IF;
 ELSE
  IF (NEW.route,NEW.account_id,NEW.version,NEW.at,NEW.partition_no)
   IS DISTINCT FROM (OLD.route,OLD.account_id,OLD.version,OLD.at,OLD.partition_no) THEN
   RAISE EXCEPTION 'Auth receiving obligation root is immutable';
  END IF;
  IF (NEW.custody_revision,NEW.physical_closure,NEW.receiving_closure)
   IS DISTINCT FROM (OLD.custody_revision,OLD.physical_closure,OLD.receiving_closure) THEN
   image:=access.auth_restore_incarnation();
   IF image IS NULL OR NEW.custody_revision IS NULL OR NEW.custody_revision<=OLD.custody_revision THEN
    RAISE EXCEPTION 'Auth original physical receiving custody operation unavailable';
   END IF;
   PERFORM 1 FROM restore_operations.auth_receiver_custody c
    JOIN restore_operations.auth_receiver_partition r USING(partition_no,control_revision)
    JOIN restore_operations.auth_receiver i USING(generation)
    JOIN access.auth_receiving_control b USING(partition_no)
    JOIN access.auth_erasure_source s USING(partition_no)
    JOIN core.partition p USING(partition_no)
    JOIN access.auth_erasure_obligation o ON o.route=c.route AND o.account_id=c.account_id
    JOIN access.auth_history_proof h ON h.route=c.route AND h.account_id=c.account_id
   WHERE c.route=NEW.route AND c.account_id=NEW.account_id AND c.partition_no=NEW.partition_no
     AND c.version=NEW.version AND c.at=NEW.at AND c.control_revision=NEW.custody_revision
     AND c.receipt_xid=pg_current_xact_id() AND c.physical_closure=NEW.physical_closure
     AND c.receiving_closure=NEW.receiving_closure AND i.access_incarnation=image
     AND b.state='active' AND b.revision=r.control_revision AND b.restore_generation=i.generation::text
     AND (s.generation,s.source_epoch,s.source_owner)=(r.source_generation,r.source_epoch,r.source_owner)
     AND s.initialized AND p.write_state='active' AND p.epoch=s.source_epoch AND p.node=s.source_owner
     AND o.version=c.version AND o.at=c.at AND o.minimum_authn_epoch=c.minimum_authn_epoch
     AND o.receipt_id=c.source_receipt_id AND h.phase='native-consumed' AND h.version=c.version AND h.at=c.at
     AND h.continuation_id=c.continuation_id AND h.receipt_id=c.source_receipt_id
   FOR SHARE OF p,s,b,o,h;
   IF NOT FOUND THEN RAISE EXCEPTION 'Auth original physical receiving custody operation unavailable'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END $$;

CREATE FUNCTION access.auth_restore_receiving(p_home integer, p_generation uuid, p_image uuid, p_database text, p_installation text, p_fence text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE s access.auth_erasure_source; b access.auth_receiving_control;
BEGIN
 IF p_image IS NULL OR access.auth_restore_incarnation() IS DISTINCT FROM p_image THEN RETURN false; END IF;
 SELECT source.* INTO s FROM core.partition p JOIN access.auth_erasure_source source USING(partition_no)
 WHERE p.partition_no=p_home AND p.write_state='active' AND source.initialized
   AND p.epoch=source.source_epoch AND p.node=source.source_owner FOR SHARE OF p,source;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO b FROM access.auth_receiving_control WHERE partition_no=p_home
   AND requested_restore=p_generation::text AND source_generation=s.generation
   AND source_epoch=s.source_epoch AND source_owner=s.source_owner FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;

 -- A lost reply can reread exactly the installation that committed with this active fence.
 IF b.state='active' THEN
  RETURN EXISTS (
   SELECT 1 FROM restore_operations.auth_receiver_partition r JOIN restore_operations.auth_receiver i USING(generation)
   WHERE r.partition_no=p_home AND r.generation=p_generation AND r.control_revision=b.revision
     AND (r.source_generation,r.source_epoch,r.source_owner)=(s.generation,s.source_epoch,s.source_owner)
     AND i.access_incarnation=p_image AND i.database_identity=p_database
     AND i.owner_installation=p_installation AND i.writer_fence=p_fence
     AND b.restore_generation=p_generation::text AND b.receiving_incarnation=p_generation::text
     AND b.database_identity=p_database AND b.owner_installation=p_installation AND b.writer_fence=p_fence
  );
 END IF;
 IF b.state<>'quarantined' THEN RETURN false; END IF;
 INSERT INTO restore_operations.auth_receiver(generation,access_incarnation,database_identity,owner_installation,writer_fence)
 VALUES(p_generation,p_image,p_database,p_installation,p_fence) ON CONFLICT DO NOTHING;
 PERFORM 1 FROM restore_operations.auth_receiver WHERE generation=p_generation AND access_incarnation=p_image
   AND database_identity=p_database AND owner_installation=p_installation AND writer_fence=p_fence;
 IF NOT FOUND THEN RETURN false; END IF;
 -- Never reissue a receipt for a superseded generation or reuse a control revision.
 INSERT INTO restore_operations.auth_receiver_partition
   (partition_no,generation,control_revision,source_generation,source_epoch,source_owner)
 VALUES(p_home,p_generation,b.revision+1,s.generation,s.source_epoch,s.source_owner) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE access.auth_receiving_control SET revision=b.revision+1,state='active',
   database_identity=p_database,receiving_incarnation=p_generation::text,restore_generation=p_generation::text,
   owner_installation=p_installation,writer_fence=p_fence
 WHERE partition_no=p_home AND revision=b.revision;
 IF NOT FOUND THEN RAISE EXCEPTION 'Auth receiving installation lost its fence'; END IF;
 RETURN true;
END $$;

CREATE FUNCTION access.auth_restore_custody(p_route integer, p_account uuid, p_version integer, p_at timestamp with time zone, p_binding jsonb, p_image uuid, p_physical text, p_receiving text) RETURNS boolean
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog'
    AS $$
DECLARE b access.auth_receiving_control; root access.auth_receiving_obligation; original record;
BEGIN
 IF p_image IS NULL OR access.auth_restore_incarnation() IS DISTINCT FROM p_image THEN RETURN false; END IF;
 SELECT control.* INTO b FROM core.partition p JOIN access.auth_erasure_source s USING(partition_no)
  JOIN access.auth_receiving_control control USING(partition_no)
  JOIN restore_operations.auth_receiver_partition r USING(partition_no)
  JOIN restore_operations.auth_receiver i ON i.generation=r.generation
 WHERE p.partition_no=p_route/16 AND p.write_state='active' AND s.initialized
   AND p.epoch=s.source_epoch AND p.node=s.source_owner
   AND (s.generation,s.source_epoch,s.source_owner)=(r.source_generation,r.source_epoch,r.source_owner)
   AND (control.source_generation,control.source_epoch,control.source_owner)=(s.generation,s.source_epoch,s.source_owner)
   AND control.state='active' AND control.revision=r.control_revision AND i.access_incarnation=p_image
   AND control.restore_generation=i.generation::text AND control.receiving_incarnation=i.generation::text
   AND control.requested_restore=i.generation::text AND control.database_identity=i.database_identity
   AND control.owner_installation=i.owner_installation AND control.writer_fence=i.writer_fence
 FOR SHARE OF p,s,control;
 IF NOT FOUND OR p_binding IS DISTINCT FROM jsonb_build_object(
    'partition',b.partition_no,'sourceGeneration',b.source_generation,'sourceEpoch',b.source_epoch,
    'sourceOwner',b.source_owner,'controlRevision',b.revision::text,'databaseIdentity',b.database_identity,
    'receivingIncarnation',b.receiving_incarnation,'restoreGeneration',b.restore_generation,
    'ownerInstallation',b.owner_installation,'writerFence',b.writer_fence) THEN RETURN false; END IF;

 SELECT o.minimum_authn_epoch,o.receipt_id,h.continuation_id INTO original
 FROM access.account a JOIN access.erasure e USING(route,account_id)
 JOIN access.auth_erasure_obligation o USING(route,account_id)
 JOIN access.auth_history_proof h USING(route,account_id)
 WHERE a.route=p_route AND a.account_id=p_account AND a.state='deleted' AND a.authn_fenced
   AND a.minimum_authn_epoch>=o.minimum_authn_epoch AND e.version=p_version AND e.at=p_at
   AND o.version=e.version AND o.at=e.at AND h.phase='native-consumed'
   AND h.version=e.version AND h.at=e.at AND h.receipt_id=o.receipt_id
 FOR SHARE OF a,e,o,h;
 IF NOT FOUND THEN RETURN false; END IF;
 SELECT * INTO root FROM access.auth_receiving_obligation
 WHERE route=p_route AND account_id=p_account AND version=p_version AND at=p_at FOR UPDATE;
 IF NOT FOUND OR root.custody_revision>b.revision THEN RETURN false; END IF;
 IF root.custody_revision=b.revision THEN
  RETURN EXISTS (
   SELECT 1 FROM restore_operations.auth_receiver_custody c
   WHERE c.route=p_route AND c.account_id=p_account AND c.version=p_version AND c.at=p_at
     AND c.control_revision=b.revision AND c.minimum_authn_epoch=original.minimum_authn_epoch
     AND c.source_receipt_id=original.receipt_id AND c.continuation_id=original.continuation_id
     AND c.physical_closure=p_physical AND c.receiving_closure=p_receiving
     AND root.physical_closure=p_physical AND root.receiving_closure=p_receiving
  );
 END IF;
 INSERT INTO restore_operations.auth_receiver_custody
  (partition_no,route,account_id,version,at,control_revision,minimum_authn_epoch,
   source_receipt_id,continuation_id,physical_closure,receiving_closure)
 VALUES(b.partition_no,p_route,p_account,p_version,p_at,b.revision,original.minimum_authn_epoch,
   original.receipt_id,original.continuation_id,p_physical,p_receiving) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE access.auth_receiving_obligation SET custody_revision=b.revision,
   physical_closure=p_physical,receiving_closure=p_receiving
 WHERE route=p_route AND account_id=p_account;
 IF NOT FOUND THEN RAISE EXCEPTION 'Auth receiving custody lost its fence'; END IF;
 RETURN true;
END $$;

-- migrate:down
-- The previous revision cannot enforce a recovered generation's custody.
DO $$ BEGIN RAISE EXCEPTION 'Auth receiving fences are forward-only'; END $$;
