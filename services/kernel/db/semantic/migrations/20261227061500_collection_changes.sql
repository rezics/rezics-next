-- migrate:up
-- Private, co-located validation of an ordered Collection. The same allocation
-- fence also orders Rating. Sequence values are never commit positions.
CREATE SEQUENCE semantic.collection_change_clock CACHE 1 NO CYCLE;
CREATE SEQUENCE semantic.collection_change_issued CACHE 1 NO CYCLE;

-- Only the barrier calls setval here, never nextval. The magnitude reserves a
-- clock position and the sign directs new grants. Both survive rollback together.
CREATE SEQUENCE semantic.collection_change_turn MINVALUE -9223372036854775807 START WITH 0 CACHE 1 NO CYCLE;

CREATE FUNCTION semantic.collection_change_stamp() RETURNS bigint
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

CREATE FUNCTION semantic.collection_change_barrier() RETURNS bigint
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

CREATE TABLE semantic.collection_change_domain (
    partition_no integer PRIMARY KEY CHECK (partition_no = 0),
    generation uuid DEFAULT gen_random_uuid() NOT NULL,
    truncated_at bigint DEFAULT 0 NOT NULL CHECK (truncated_at >= 0)
);
INSERT INTO semantic.collection_change_domain (partition_no) VALUES (0);

-- Keep only routed live keys. An actual deletion or unexplained loss leaves
-- a route-local floor instead of a permanent private Subject tombstone.
CREATE TABLE semantic.collection_change (
    route integer NOT NULL,
    subject_id uuid NOT NULL,
    stamp bigint NOT NULL CHECK (stamp > 0),
    base_stamp bigint CONSTRAINT collection_change_base_stamp_check CHECK (base_stamp > 0 AND base_stamp <= stamp),
    base_writer_xid xid8,
    PRIMARY KEY (route, subject_id),
    FOREIGN KEY (route, subject_id) REFERENCES semantic.subject(route, subject_id) ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX collection_change_all ON semantic.collection_change (stamp) INCLUDE (route, subject_id);
CREATE INDEX collection_change_base ON semantic.collection_change (base_stamp) INCLUDE (route, subject_id)
  WHERE base_stamp IS NOT NULL;

CREATE TABLE semantic.collection_change_reset (
    route integer PRIMARY KEY CHECK (route BETWEEN 0 AND 65535),
    stamp bigint NOT NULL CHECK (stamp > 0),
    base_stamp bigint CONSTRAINT collection_change_reset_base_stamp_check CHECK (base_stamp > 0 AND base_stamp <= stamp)
);
CREATE INDEX collection_change_reset_all ON semantic.collection_change_reset (stamp);
CREATE INDEX collection_change_reset_base ON semantic.collection_change_reset (base_stamp)
  WHERE base_stamp IS NOT NULL;

CREATE FUNCTION semantic.record_collection_change(r integer, k uuid, statements_only boolean) RETURNS void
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

CREATE FUNCTION semantic.capture_collection_change() RETURNS trigger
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

CREATE FUNCTION semantic.rotate_collection_changes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  UPDATE semantic.collection_change_domain
     SET generation=gen_random_uuid(),truncated_at=semantic.collection_change_stamp()
   WHERE partition_no=0;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Collection change domain is missing' USING ERRCODE='55000';
  END IF;
  RETURN NULL;
END;
$$;

-- Installation, storage, route placement and restore must agree at every
-- observation. A sequence's current position cannot certify a read.
CREATE FUNCTION semantic.collection_change_lineage() RETURNS text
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

-- Only direct, typed ownership keys reach the index. Imported fences,
-- erasures (including personal agents and qualifiers) and release changes
-- have no complete local inverse and therefore invalidate a whole stream.
DO $$
DECLARE
  item record;
  hook text;
BEGIN
  FOR item IN SELECT * FROM (VALUES
    ('semantic.subject','base'),
    ('semantic.revision','base'),
    ('semantic.redirect','base'),
    ('semantic.search_selection_state','base'),
    ('semantic.fact','base'),
    ('semantic.term_head','base'),
    ('semantic.search_selected','statement'),
    ('semantic.adoption','statement'),
    ('semantic.acceptance_current','statement'),
    ('semantic.candidate','statement'),
    ('semantic.hidden_candidate','statement'),
    ('semantic.record_lifecycle','statement'),
    ('semantic.statement_disclosure','statement'),
    ('semantic.retraction','statement'),
    ('semantic.definition_activation','wide'),
    ('semantic.definition_release','wide'),
    ('semantic.context','context'),
    ('semantic.context_extension','context'),
    ('semantic.context_extension_activation','context'),
    ('semantic.release_composite','composite'),
    ('content.source_fences','source'),
    ('access.erasure','wide'),
    ('semantic.collection_change','loss'),
    ('semantic.collection_change_reset','reset')
  ) AS t(relation_name,scope) LOOP
    hook := 'collection_change_'||split_part(item.relation_name,'.',2);
    EXECUTE format('CREATE TRIGGER %I AFTER %s ON %s FOR EACH ROW EXECUTE FUNCTION semantic.capture_collection_change(%L)',
      hook,CASE WHEN item.scope IN ('loss','reset') THEN 'DELETE'
                WHEN item.relation_name='access.erasure' THEN 'INSERT OR DELETE OR UPDATE OF route, account_id'
                ELSE 'INSERT OR DELETE OR UPDATE' END,item.relation_name,item.scope);
    EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER %I',item.relation_name,hook);
    EXECUTE format('CREATE TRIGGER %I AFTER TRUNCATE ON %s FOR EACH STATEMENT EXECUTE FUNCTION semantic.rotate_collection_changes()',
      hook||'_truncate',item.relation_name);
    EXECUTE format('ALTER TABLE %s ENABLE ALWAYS TRIGGER %I',item.relation_name,hook||'_truncate');
  END LOOP;
END;
$$;

-- migrate:down
DO $$
DECLARE
  item record;
BEGIN
  FOR item IN SELECT tgrelid::regclass AS relation_name,tgname FROM pg_trigger
    WHERE tgfoid IN ('semantic.capture_collection_change()'::regprocedure,
                     'semantic.rotate_collection_changes()'::regprocedure)
  LOOP
    EXECUTE format('DROP TRIGGER %I ON %s',item.tgname,item.relation_name);
  END LOOP;
END;
$$;

DROP FUNCTION semantic.collection_change_lineage();
DROP FUNCTION semantic.rotate_collection_changes();
DROP FUNCTION semantic.capture_collection_change();
DROP FUNCTION semantic.record_collection_change(integer,uuid,boolean);
DROP TABLE semantic.collection_change_reset;
DROP TABLE semantic.collection_change;
DROP TABLE semantic.collection_change_domain;
DROP FUNCTION semantic.collection_change_barrier();
DROP FUNCTION semantic.collection_change_stamp();
DROP SEQUENCE semantic.collection_change_turn;
DROP SEQUENCE semantic.collection_change_issued;
DROP SEQUENCE semantic.collection_change_clock;
