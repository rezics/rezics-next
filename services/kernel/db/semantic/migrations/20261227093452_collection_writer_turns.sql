-- migrate:up
-- Stop Collection readers and all stamp writers (including Rating) before
-- changing grants. The two protocols cannot share a live writer population.
ALTER TABLE semantic.collection_change ADD COLUMN base_writer_xid xid8;

-- Only the barrier calls setval here, never nextval. The magnitude reserves a
-- clock position and the sign directs new grants. Both survive rollback together.
CREATE SEQUENCE semantic.collection_change_turn MINVALUE -9223372036854775807 START WITH 0 CACHE 1 NO CYCLE;

CREATE OR REPLACE FUNCTION semantic.collection_change_stamp() RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
  reserved bigint;
  allocated bigint;
BEGIN
  -- A late grant on the other lane is safe: either lane prevents two
  -- successive flips. Never choose the lane from a writer's MVCC snapshot.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('semantic.collection-change/v1',(last_value<0)::integer))
    FROM semantic.collection_change_turn;
  -- Sample both floors after the grant, before allocating. A later flip can
  -- reserve a higher value but cannot seal it while this grant survives.
  SELECT greatest(abs(t.last_value),CASE WHEN i.is_called THEN i.last_value ELSE 0 END)
    INTO STRICT reserved
    FROM semantic.collection_change_turn t CROSS JOIN semantic.collection_change_issued i;
  allocated := nextval('semantic.collection_change_clock');
  IF allocated<=reserved THEN
    RAISE EXCEPTION 'Collection change allocator is behind its barrier' USING ERRCODE='55000';
  END IF;
  RETURN allocated;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.collection_change_barrier() RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
  turn bigint;
  issued bigint;
  active integer;
  idle boolean;
  cut bigint;
BEGIN
  IF pg_current_xact_id_if_assigned() IS NOT NULL THEN
    RAISE EXCEPTION 'Collection barrier requires a separate statement' USING ERRCODE='25001';
  END IF;
  -- Only one opener can sample or switch lanes. No exclusive ever queues
  -- ahead of a writer that might already hold another writer's row lock.
  IF NOT pg_try_advisory_xact_lock(hashtextextended('semantic.collection-change/v1',2)) THEN
    RETURN NULL;
  END IF;
  SELECT t.last_value,CASE WHEN i.is_called THEN i.last_value ELSE 0 END
    INTO STRICT turn,issued
    FROM semantic.collection_change_turn t CROSS JOIN semantic.collection_change_issued i;
  active := (turn<0)::integer;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('semantic.collection-change/v1',1-active)) THEN
    RETURN NULL;
  END IF;
  idle := pg_try_advisory_xact_lock(hashtextextended('semantic.collection-change/v1',active));
  cut := nextval('semantic.collection_change_clock');
  IF cut<=greatest(abs(turn),issued) THEN
    RAISE EXCEPTION 'Collection change allocator is behind its barrier' USING ERRCODE='55000';
  END IF;
  IF idle THEN
    PERFORM setval('semantic.collection_change_issued',cut,true);
    RETURN cut;
  END IF;

  -- At the previous flip today's active lane was exclusively held through
  -- reservation. The opposite lane has now drained. Only that earlier cut
  -- can be issued. An idle issuance or an interrupted flip can supersede it.
  IF abs(turn)>issued THEN
    PERFORM setval('semantic.collection_change_issued',abs(turn),true);
  END IF;
  PERFORM setval('semantic.collection_change_turn',CASE WHEN active=0 THEN -cut ELSE cut END,true);
  RETURN CASE WHEN abs(turn)>issued THEN abs(turn) END;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.record_collection_change(r integer, k uuid, statements_only boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  change_stamp bigint := semantic.collection_change_stamp();
  common_stamp bigint := CASE WHEN NOT statements_only THEN change_stamp END;
BEGIN
  IF k IS NOT NULL AND get_byte(uuid_send(k),6)>>4 IN (7,8) AND get_byte(uuid_send(k),8)>>6=2 THEN
    INSERT INTO semantic.collection_change AS c (route,subject_id,stamp,base_stamp,base_writer_xid)
    SELECT r,k,change_stamp,common_stamp,CASE WHEN NOT statements_only THEN pg_current_xact_id() END
    FROM semantic.subject s
    WHERE (s.route,s.subject_id)=(r,k)
    ON CONFLICT (route,subject_id) DO UPDATE
    SET stamp=greatest(c.stamp,EXCLUDED.stamp),
        base_stamp=greatest(c.base_stamp,EXCLUDED.base_stamp),
        base_writer_xid=EXCLUDED.base_writer_xid;
    IF FOUND THEN RETURN; END IF;
  END IF;
  INSERT INTO semantic.collection_change_reset AS f (route,stamp,base_stamp)
  VALUES (r,change_stamp,common_stamp)
  ON CONFLICT (route) DO UPDATE
  SET stamp=greatest(f.stamp,EXCLUDED.stamp),
      base_stamp=greatest(f.base_stamp,EXCLUDED.base_stamp);
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_collection_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_route integer;
  new_route integer;
  old_key uuid;
  new_key uuid;
  old_context uuid;
  new_context uuid;
  global_context constant uuid := '00000000-0000-8000-8000-000000000000';
  local_key boolean := TG_ARGV[0] IN ('base','statement');
  statements_only boolean := TG_ARGV[0] IN ('statement','source','context','composite');
BEGIN
  IF TG_ARGV[0]='reset' THEN
    RAISE EXCEPTION 'Collection change floors cannot be removed' USING ERRCODE='23514';
  END IF;
  IF TG_OP<>'INSERT' THEN
    IF TG_ARGV[0]='composite' THEN
      old_route := OLD.extension_route;
      old_context := OLD.extension_context_id;
    ELSE
      old_route := OLD.route;
      IF TG_ARGV[0]='context' THEN old_context := OLD.context_id; END IF;
    END IF;
    IF local_key THEN old_key := OLD.subject_id; END IF;
  END IF;
  IF TG_OP<>'DELETE' THEN
    IF TG_ARGV[0]='composite' THEN
      new_route := NEW.extension_route;
      new_context := NEW.extension_context_id;
    ELSE
      new_route := NEW.route;
      IF TG_ARGV[0]='context' THEN new_context := NEW.context_id; END IF;
    END IF;
    IF local_key THEN new_key := NEW.subject_id; END IF;
  END IF;
  -- Ordered predicates admit only published roots and registered Global
  -- ancestors. A mixed move still fences both sides. Holder changes,
  -- imported fences, erasure and truncation keep their independent cuts.
  IF TG_ARGV[0] IN ('context','composite') AND
     (TG_OP='INSERT' OR old_context<>global_context) AND
     (TG_OP='DELETE' OR new_context<>global_context) THEN
    RETURN NULL;
  END IF;
  -- A base write covers both streams until this writer releases its shared
  -- transaction fence. Reuse only its own tuple for a keyed child insert.
  -- A rolled-back marker disappears. A subtransaction xmin takes the full path.
  IF TG_OP='INSERT' AND local_key AND TG_TABLE_NAME<>'subject' THEN
    IF EXISTS (SELECT FROM semantic.collection_change c
               WHERE (c.route,c.subject_id)=(new_route,new_key)
                 AND c.base_writer_xid=pg_current_xact_id() AND c.xmin=c.base_writer_xid::xid
                 AND c.base_stamp=c.stamp) THEN
      RETURN NULL;
    END IF;
  END IF;
  -- Lock a moved pair in key order. A same-key change needs one allocation.
  IF old_route IS NOT NULL AND (new_route IS NULL OR old_route<new_route OR
      (old_route=new_route AND old_key<new_key)) THEN
    PERFORM semantic.record_collection_change(old_route,old_key,statements_only);
  END IF;
  IF new_route IS NOT NULL THEN
    PERFORM semantic.record_collection_change(new_route,new_key,statements_only);
    IF old_route>new_route OR (old_route=new_route AND old_key>new_key) THEN
      PERFORM semantic.record_collection_change(old_route,old_key,statements_only);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.collection_change_lineage() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT encode(sha256(convert_to(
    core.subject_retention_store_v1()||'/'||f.restore_generation::text||'/'||p.generation::text||
    '/'||d.generation::text||'/'||pg_relation_filenode(c.seqrelid)::text||
    '/'||pg_relation_filenode(i.seqrelid)::text||'/'||pg_relation_filenode(t.seqrelid)::text,'UTF8')),'hex')
  FROM core.partition_coverage p
  CROSS JOIN dbos.workflow_writer_fence_domain f
  CROSS JOIN semantic.collection_change_domain d
  CROSS JOIN pg_catalog.pg_sequence c
  CROSS JOIN pg_catalog.pg_sequence i
  CROSS JOIN pg_catalog.pg_sequence t
  WHERE p.singleton AND p.ready AND f.singleton AND d.partition_no=0 AND NOT pg_is_in_recovery()
    AND c.seqrelid='semantic.collection_change_clock'::regclass
    AND i.seqrelid='semantic.collection_change_issued'::regclass
    AND t.seqrelid='semantic.collection_change_turn'::regclass
    AND NOT t.seqcycle AND t.seqcache=1 AND t.seqincrement=1 AND t.seqstart=0
    AND t.seqmin=-9223372036854775807 AND t.seqmax=9223372036854775807
    AND NOT c.seqcycle AND NOT i.seqcycle AND c.seqcache=1 AND i.seqcache=1
    AND c.seqincrement=1 AND i.seqincrement=1
$$;

-- Rotate the singleton so no checkpoint predating the change can return
-- through a later rollback to the original sequence layout.
UPDATE semantic.collection_change_domain SET generation=gen_random_uuid() WHERE partition_no=0;

-- migrate:down
-- Apply the same drain before restoring the earlier writer protocol.
CREATE OR REPLACE FUNCTION semantic.collection_change_stamp() RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
  allocated bigint;
BEGIN
  PERFORM pg_advisory_xact_lock_shared(hashtextextended('semantic.collection-change/v1',0));
  allocated := nextval('semantic.collection_change_clock');
  -- A writer can have an older MVCC snapshot than the last successful barrier.
  -- Guard against a rewound allocator with the non-MVCC issued floor.
  IF EXISTS (SELECT FROM semantic.collection_change_issued WHERE is_called AND last_value>=allocated) THEN
    RAISE EXCEPTION 'Collection change allocator is behind its barrier' USING ERRCODE='55000';
  END IF;
  RETURN allocated;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.collection_change_barrier() RETURNS bigint
    LANGUAGE plpgsql
    AS $$
DECLARE
  barrier bigint;
BEGIN
  IF pg_current_xact_id_if_assigned() IS NOT NULL THEN
    RAISE EXCEPTION 'Collection barrier requires a separate statement' USING ERRCODE='25001';
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('semantic.collection-change/v1',0)) THEN
    RETURN NULL;
  END IF;
  barrier := semantic.collection_change_stamp();
  -- Only the exclusive holder issues this floor. Even a lost reply is safe.
  PERFORM setval('semantic.collection_change_issued',barrier,true);
  RETURN barrier;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.record_collection_change(r integer, k uuid, statements_only boolean) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE
  change_stamp bigint := semantic.collection_change_stamp();
  common_stamp bigint := CASE WHEN NOT statements_only THEN change_stamp END;
BEGIN
  IF k IS NOT NULL AND get_byte(uuid_send(k),6)>>4 IN (7,8) AND get_byte(uuid_send(k),8)>>6=2 THEN
    INSERT INTO semantic.collection_change AS c (route,subject_id,stamp,base_stamp)
    SELECT r,k,change_stamp,common_stamp FROM semantic.subject s
    WHERE (s.route,s.subject_id)=(r,k)
    ON CONFLICT (route,subject_id) DO UPDATE
    SET stamp=greatest(c.stamp,EXCLUDED.stamp),
        base_stamp=greatest(c.base_stamp,EXCLUDED.base_stamp);
    IF FOUND THEN RETURN; END IF;
  END IF;
  INSERT INTO semantic.collection_change_reset AS f (route,stamp,base_stamp)
  VALUES (r,change_stamp,common_stamp)
  ON CONFLICT (route) DO UPDATE
  SET stamp=greatest(f.stamp,EXCLUDED.stamp),
      base_stamp=greatest(f.base_stamp,EXCLUDED.base_stamp);
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_collection_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  old_route integer;
  new_route integer;
  old_key uuid;
  new_key uuid;
  old_context uuid;
  new_context uuid;
  global_context constant uuid := '00000000-0000-8000-8000-000000000000';
  local_key boolean := TG_ARGV[0] IN ('base','statement');
  statements_only boolean := TG_ARGV[0] IN ('statement','source','context','composite');
BEGIN
  IF TG_ARGV[0]='reset' THEN
    RAISE EXCEPTION 'Collection change floors cannot be removed' USING ERRCODE='23514';
  END IF;
  IF TG_OP<>'INSERT' THEN
    IF TG_ARGV[0]='composite' THEN
      old_route := OLD.extension_route;
      old_context := OLD.extension_context_id;
    ELSE
      old_route := OLD.route;
      IF TG_ARGV[0]='context' THEN old_context := OLD.context_id; END IF;
    END IF;
    IF local_key THEN old_key := OLD.subject_id; END IF;
  END IF;
  IF TG_OP<>'DELETE' THEN
    IF TG_ARGV[0]='composite' THEN
      new_route := NEW.extension_route;
      new_context := NEW.extension_context_id;
    ELSE
      new_route := NEW.route;
      IF TG_ARGV[0]='context' THEN new_context := NEW.context_id; END IF;
    END IF;
    IF local_key THEN new_key := NEW.subject_id; END IF;
  END IF;
  -- Ordered predicates admit only published roots and registered Global
  -- ancestors. A mixed move still fences both sides. Holder changes,
  -- imported fences, erasure and truncation keep their independent cuts.
  IF TG_ARGV[0] IN ('context','composite') AND
     (TG_OP='INSERT' OR old_context<>global_context) AND
     (TG_OP='DELETE' OR new_context<>global_context) THEN
    RETURN NULL;
  END IF;
  -- Lock a moved pair in key order. A same-key change needs one allocation.
  IF old_route IS NOT NULL AND (new_route IS NULL OR old_route<new_route OR
      (old_route=new_route AND old_key<new_key)) THEN
    PERFORM semantic.record_collection_change(old_route,old_key,statements_only);
  END IF;
  IF new_route IS NOT NULL THEN
    PERFORM semantic.record_collection_change(new_route,new_key,statements_only);
    IF old_route>new_route OR (old_route=new_route AND old_key>new_key) THEN
      PERFORM semantic.record_collection_change(old_route,old_key,statements_only);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.collection_change_lineage() RETURNS text
    LANGUAGE sql STABLE
    AS $$
  SELECT encode(sha256(convert_to(
    core.subject_retention_store_v1()||'/'||f.restore_generation::text||'/'||p.generation::text||
    '/'||d.generation::text||'/'||pg_relation_filenode(c.seqrelid)::text||
    '/'||pg_relation_filenode(i.seqrelid)::text,'UTF8')),'hex')
  FROM core.partition_coverage p
  CROSS JOIN dbos.workflow_writer_fence_domain f
  CROSS JOIN semantic.collection_change_domain d
  CROSS JOIN pg_catalog.pg_sequence c
  CROSS JOIN pg_catalog.pg_sequence i
  WHERE p.singleton AND p.ready AND f.singleton AND d.partition_no=0 AND NOT pg_is_in_recovery()
    AND c.seqrelid='semantic.collection_change_clock'::regclass
    AND i.seqrelid='semantic.collection_change_issued'::regclass
    AND NOT c.seqcycle AND NOT i.seqcycle AND c.seqcache=1 AND i.seqcache=1
    AND c.seqincrement=1 AND i.seqincrement=1
$$;

ALTER TABLE semantic.collection_change DROP COLUMN base_writer_xid;
DROP SEQUENCE semantic.collection_change_turn;
UPDATE semantic.collection_change_domain SET generation=gen_random_uuid() WHERE partition_no=0;
