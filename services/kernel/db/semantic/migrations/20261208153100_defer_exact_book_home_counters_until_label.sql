-- migrate:up
CREATE OR REPLACE FUNCTION semantic.capture_canonical_identity_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  originals uuid[] := ARRAY[]::uuid[];
  controls integer[] := ARRAY[]::integer[];
  previous_target uuid;
  home integer;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.subject_id,OLD.target];
      -- After deletion/update, the newly selected redirect can restore another terminal.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=OLD.route AND subject_id=OLD.subject_id ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.subject_id,NEW.target];
      -- An INSERT has no OLD row: retain the superseded selected target explicitly.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=NEW.route AND subject_id=NEW.subject_id AND sequence<>NEW.sequence
        ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
  ELSE
    -- An inserted self mapping is already its own terminal. The row's route
    -- constraint binds the original UUID to the same home as its control.
    IF TG_OP='INSERT' AND NEW.original=NEW.terminal AND NEW.control_partition=NEW.route/16 THEN
      IF NEW.origin='creation' AND NEW.control_group=NEW.original AND current_setting('semantic.book_birth_home',true)=
        NEW.original::text||':'||NEW.recorded_transaction_id::text||':subject' THEN
        PERFORM set_config('semantic.book_birth_home',
          NEW.original::text||':'||NEW.recorded_transaction_id::text||':mapping',true);
        RETURN NULL;
      END IF;
      INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(NEW.control_partition,1)
        ON CONFLICT(partition_no) DO UPDATE SET canonical_generation=partition_subjects.canonical_generation+1;
      RETURN NULL;
    END IF;
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.original,OLD.terminal];
      controls := array_append(controls,OLD.control_partition);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.original,NEW.terminal];
      controls := array_append(controls,NEW.control_partition);
    END IF;
  END IF;
  -- At most six distinct originals, six keyed terminal lookups and two control homes.
  -- Sorting makes the added home-row locks deterministic. Native command contention retries
  -- retain the original mutation's atomicity; neither generation nor delivery escapes rollback.
  FOR home IN
    WITH ids AS (SELECT DISTINCT id FROM unnest(originals) AS input(id) WHERE id IS NOT NULL),
    affected AS (
      SELECT id FROM ids
      UNION
      SELECT mapping.terminal FROM ids
      JOIN semantic.identity_epoch_mapping AS mapping
        ON mapping.route=get_byte(uuid_send(ids.id),10)*256+get_byte(uuid_send(ids.id),11)
       AND mapping.original=ids.id
    )
    SELECT (get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11))/16 FROM affected
    UNION SELECT value FROM unnest(controls) AS input(value) WHERE value IS NOT NULL
    ORDER BY 1
  LOOP
    INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(home,1)
      ON CONFLICT(partition_no) DO UPDATE
      SET canonical_generation=partition_subjects.canonical_generation+1;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
  initial_label boolean;
  deferred_home boolean;
  seeded_name boolean;
  count_visible boolean;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    initial_label:=current_setting('semantic.initial_label_subject',true)=owner.subject_id::text;
    deferred_home:=initial_label AND current_setting('semantic.book_birth_home',true)=
      owner.subject_id::text||':'||current_setting('semantic.erasure_native_transaction',true)||':mapping';
    seeded_name:=TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id);
    count_visible:=seeded_name AND initial_label AND owner.changes=1;
    IF deferred_home AND count_visible IS NOT TRUE THEN
      -- A refresh updates the Subject and requires its own population to be present.
      UPDATE semantic.partition_subjects SET canonical_count=canonical_count+1, canonical_generation=canonical_generation+2
        WHERE partition_no=owner.route/16;
      IF NOT FOUND THEN RAISE EXCEPTION 'Deferred Book home is missing'; END IF;
      PERFORM set_config('semantic.book_birth_home','',true);
      deferred_home:=false;
    END IF;
    IF seeded_name THEN
      extra:=owner.changes;
    ELSE
      PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
      extra:=owner.changes-1;
    END IF;
    CONTINUE WHEN extra=0;
    -- Each label still advances the native witnesses. The holder and purge
    -- boundary and deferred Source capture have already been established.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    IF count_visible THEN
      UPDATE semantic.partition_subjects
        SET canonical_count=canonical_count+CASE WHEN deferred_home THEN 1 ELSE 0 END,
            canonical_generation=canonical_generation+2*extra+CASE WHEN deferred_home THEN 2 ELSE 0 END,
            visible=visible+1
        WHERE partition_no=owner.route/16;
      IF FOUND THEN
        PERFORM set_config('semantic.initial_label_subject','',true);
        IF deferred_home THEN PERFORM set_config('semantic.book_birth_home','',true); END IF;
      END IF;
    ELSE
      UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
        WHERE partition_no=owner.route/16;
    END IF;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's Subject write.
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_subject_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF TG_OP='INSERT' AND NEW.type='schema:Book' AND NEW.canonical_name IS NOT NULL
    AND current_setting('semantic.book_birth_home',true)=
      NEW.subject_id::text||':'||NEW.recorded_transaction_id::text||':offer' THEN
    -- Keep the early row lock and postpone only its counter writes.
    PERFORM 1 FROM semantic.partition_subjects WHERE partition_no=NEW.route/16 FOR NO KEY UPDATE;
    IF FOUND THEN
      PERFORM set_config('semantic.book_birth_home',
        NEW.subject_id::text||':'||NEW.recorded_transaction_id::text||':subject',true);
      RETURN NULL;
    END IF;
  END IF;
  -- Updating a Subject within its home used to remove and re-add its count.
  -- Both generation increments remain visible at commit, with one row write.
  IF TG_OP='UPDATE' AND OLD.route/16=NEW.route/16 THEN
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2
      WHERE partition_no=NEW.route/16 AND canonical_count>0;
    IF FOUND THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE semantic.partition_subjects
      SET canonical_count=canonical_count-1,canonical_generation=canonical_generation+1
      WHERE partition_no=OLD.route/16;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO semantic.partition_subjects(partition_no,canonical_count,canonical_generation)
      VALUES(NEW.route/16,1,1)
      ON CONFLICT(partition_no) DO UPDATE SET canonical_count=partition_subjects.canonical_count+1,
        canonical_generation=partition_subjects.canonical_generation+1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.create_subject_and_revision(p_route integer, p_subject uuid, p_type text, p_tx uuid, p_facts integer, p_release text, p_labels jsonb, p_actor uuid, p_source jsonb, p_source_home integer, OUT denied boolean, OUT source_revision double precision) RETURNS record
    LANGUAGE plpgsql
    AS $$
DECLARE
  agent_denied boolean;
  home_offer text;
BEGIN
  IF p_source_home IS NOT NULL THEN
    IF p_source_home<>p_route/16 THEN
      RAISE EXCEPTION 'Book source set does not belong to the Subject home' USING ERRCODE='23514';
    END IF;
    INSERT INTO semantic.record_source_set(partition_no,transaction_id)
      VALUES(p_source_home,p_tx) RETURNING revision::double precision INTO source_revision;
    IF p_type='schema:Book' AND p_facts=1 AND p_actor IS NOT NULL AND jsonb_array_length(p_labels)=1
      AND coalesce(current_setting('semantic.book_birth_home',true),'')='' THEN
      home_offer:=p_subject::text||':'||p_tx::text||':offer';
      PERFORM set_config('semantic.book_birth_home',home_offer,true);
    END IF;
  END IF;

  WITH input AS MATERIALIZED (
    SELECT p_route AS route,p_subject AS subject_id,p_type AS type,
      p_tx AS transaction_id,p_facts AS current_facts,
      p_release AS current_release,p_labels AS labels,
      p_actor AS actor
  ), blocked_agent AS MATERIALIZED (
    SELECT EXISTS (
      SELECT FROM input i
      JOIN semantic.subject s ON (s.route,s.subject_id)=(i.route,i.subject_id)
      JOIN semantic.account_agent_subject a ON (a.route,a.subject_id)=(s.route,s.subject_id)
      WHERE i.actor IS NOT NULL AND s.visibility='visible' AND NOT a.verified AND a.account_id<>i.actor
    ) AS denied
  ), prepared AS MATERIALIZED (
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,
      label.name,CASE WHEN label.name IS NOT NULL THEN
        set_config('semantic.canonical_book_birth',input.subject_id::text,true) END AS canonical_birth
    FROM input
    LEFT JOIN LATERAL (
      SELECT l.body #>> '{}' AS name
      FROM jsonb_to_recordset(input.labels) l(language text,slot_id uuid,log_seq integer,body jsonb)
      WHERE input.type='schema:Book' AND jsonb_typeof(l.body)='string'
      ORDER BY l.language COLLATE "C",l.slot_id DESC,l.log_seq DESC LIMIT 1
    ) label ON true
    WHERE NOT (SELECT blocked_agent.denied FROM blocked_agent)
  ), created AS (
    INSERT INTO semantic.subject
      (route, subject_id, type, recorded_transaction_id, current_facts, current_release, book_birth_lineage, canonical_name)
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,
           CASE WHEN input.type='schema:Book' THEN (
             SELECT core.subject_retention_store_v1()||'/'||restore.restore_generation::text
             FROM dbos.workflow_writer_fence_domain restore WHERE restore.singleton
           ) END,
           CASE WHEN input.canonical_birth IS NOT NULL THEN input.name END
    FROM prepared input
    RETURNING route, subject_id
  ), privacy AS (
    -- A Subject born after generation repair needs a privacy position on its first public read.
    -- Use the same locked Source head as repair, preserving any reduction already recorded for this ID.
    INSERT INTO semantic.public_filter_privacy_subject (partition_no, route, subject_id, owner_epoch, position)
    SELECT h.partition_no, s.route, s.subject_id, h.owner_epoch, h.position
    FROM created s
    JOIN semantic.public_filter_privacy_head h ON h.partition_no = s.route / 16
    JOIN core.partition p ON p.partition_no = h.partition_no AND p.epoch = h.owner_epoch
    WHERE p.write_state = 'active' AND NOT h.population_fenced
    FOR UPDATE OF h
    ON CONFLICT (partition_no, subject_id) DO NOTHING
  )
  SELECT blocked_agent.denied INTO STRICT agent_denied FROM blocked_agent;
  IF home_offer=current_setting('semantic.book_birth_home',true) THEN
    PERFORM set_config('semantic.book_birth_home','',true);
  END IF;

  -- Finish Subject and privacy triggers before the initial revision.
  IF NOT agent_denied THEN
    INSERT INTO semantic.revision (route, subject_id, revision, kind, release, recorded_transaction_id, source)
    VALUES (p_route, p_subject, 1, 'create', p_release, p_tx, p_source);
  END IF;
  denied:=agent_denied;
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.commit_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE saved semantic.record_source_set;
BEGIN
 IF split_part(current_setting('semantic.book_birth_home',true),':',2)=NEW.transaction_id::text THEN
  RAISE EXCEPTION 'Deferred Book home was not counted at label close' USING ERRCODE='23514';
 END IF;
 SELECT * INTO STRICT saved FROM semantic.record_source_set
  WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
 IF NOT saved.sealed OR saved.native_xid<>pg_current_xact_id()::text OR NOT EXISTS(
  SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=saved.partition_no AND b.transaction_id=saved.transaction_id
    AND b.xmin=pg_current_xact_id()::xid) THEN
  RAISE EXCEPTION 'Semantic record source set requires a sealed native current command' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.write_initial_subject_label_body(p_route integer, p_subject uuid, p_tx uuid, p_source_revision integer, p_members jsonb, p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := p_route / 16;
  publication jsonb;
  seeded_book boolean := current_setting('semantic.canonical_book_birth',true)=p_subject::text;
  previous_subject text;
  counted boolean := false;
BEGIN
  PERFORM semantic.append_record_source_set(home, p_tx, p_source_revision, p_members);
  IF seeded_book THEN
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
  END IF;
  INSERT INTO semantic.fact (
    route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
    recorded_transaction_id, release, relation
  ) VALUES (
    p_route, p_subject, p_slot, p_log_seq, 'assert', 'label', p_language, NULL, NULL, p_body,
    p_tx, NULL, false
  );
  IF seeded_book THEN
    -- The exact canonical label close can take the visible increment with its home update.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;
  IF NOT counted THEN
    IF current_setting('semantic.book_birth_home',true)=p_subject::text||':'||p_tx::text||':mapping' THEN
      UPDATE semantic.partition_subjects
        SET canonical_count=canonical_count+1, canonical_generation=canonical_generation+2, visible=visible+1
        WHERE partition_no=home;
      IF NOT FOUND THEN RAISE EXCEPTION 'Deferred Book home is missing'; END IF;
      PERFORM set_config('semantic.book_birth_home','',true);
    ELSE
      UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = home;
    END IF;
  END IF;
  publication := semantic.record_initial_subject_page_label(
    p_route, p_subject, p_tx::text || ':label:' || p_language, p_language, p_digest, p_time
  );
  -- A retained publication point or dependency returns to the Page owner before sealing.
  IF publication->>'stage' = 'done' THEN
    PERFORM semantic.seal_record_source_set(home, p_tx, p_source_revision);
  END IF;
  RETURN publication;
END;
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.capture_canonical_identity_generation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  originals uuid[] := ARRAY[]::uuid[];
  controls integer[] := ARRAY[]::integer[];
  previous_target uuid;
  home integer;
BEGIN
  IF TG_TABLE_NAME='redirect' THEN
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.subject_id,OLD.target];
      -- After deletion/update, the newly selected redirect can restore another terminal.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=OLD.route AND subject_id=OLD.subject_id ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.subject_id,NEW.target];
      -- An INSERT has no OLD row: retain the superseded selected target explicitly.
      SELECT target INTO previous_target FROM semantic.redirect
        WHERE route=NEW.route AND subject_id=NEW.subject_id AND sequence<>NEW.sequence
        ORDER BY sequence DESC LIMIT 1;
      originals := array_append(originals,previous_target);
    END IF;
  ELSE
    -- An inserted self mapping is already its own terminal. The row's route
    -- constraint binds the original UUID to the same home as its control.
    IF TG_OP='INSERT' AND NEW.original=NEW.terminal AND NEW.control_partition=NEW.route/16 THEN
      INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(NEW.control_partition,1)
        ON CONFLICT(partition_no) DO UPDATE SET canonical_generation=partition_subjects.canonical_generation+1;
      RETURN NULL;
    END IF;
    IF TG_OP<>'INSERT' THEN
      originals := originals || ARRAY[OLD.original,OLD.terminal];
      controls := array_append(controls,OLD.control_partition);
    END IF;
    IF TG_OP<>'DELETE' THEN
      originals := originals || ARRAY[NEW.original,NEW.terminal];
      controls := array_append(controls,NEW.control_partition);
    END IF;
  END IF;
  -- At most six distinct originals, six keyed terminal lookups and two control homes.
  -- Sorting makes the added home-row locks deterministic. Native command contention retries
  -- retain the original mutation's atomicity; neither generation nor delivery escapes rollback.
  FOR home IN
    WITH ids AS (SELECT DISTINCT id FROM unnest(originals) AS input(id) WHERE id IS NOT NULL),
    affected AS (
      SELECT id FROM ids
      UNION
      SELECT mapping.terminal FROM ids
      JOIN semantic.identity_epoch_mapping AS mapping
        ON mapping.route=get_byte(uuid_send(ids.id),10)*256+get_byte(uuid_send(ids.id),11)
       AND mapping.original=ids.id
    )
    SELECT (get_byte(uuid_send(id),10)*256+get_byte(uuid_send(id),11))/16 FROM affected
    UNION SELECT value FROM unnest(controls) AS input(value) WHERE value IS NOT NULL
    ORDER BY 1
  LOOP
    INSERT INTO semantic.partition_subjects(partition_no,canonical_generation) VALUES(home,1)
      ON CONFLICT(partition_no) DO UPDATE
      SET canonical_generation=partition_subjects.canonical_generation+1;
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_label_batch() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  owner record;
  extra bigint;
  writer_revision bigint;
  count_visible boolean;
BEGIN
  FOR owner IN SELECT route,subject_id,count(*) AS changes FROM changed_labels WHERE kind='label'
    GROUP BY route,subject_id ORDER BY route,subject_id
  LOOP
    count_visible:=false;
    IF TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id) THEN
      extra:=owner.changes;
      count_visible:=owner.changes=1
        AND current_setting('semantic.initial_label_subject',true)=owner.subject_id::text;
    ELSE
      PERFORM semantic.refresh_canonical_subject_name(owner.route,owner.subject_id);
      extra:=owner.changes-1;
    END IF;
    CONTINUE WHEN extra=0;
    -- Each label still advances the native witnesses. The holder and purge
    -- boundary and deferred Source capture have already been established.
    UPDATE semantic.kind_type_anchor_fence SET version=version+extra
      WHERE route=owner.route AND subject_id=owner.subject_id;
    UPDATE semantic.identity_public_writer SET revision=revision+extra WHERE partition_no=owner.route/16
      RETURNING revision INTO STRICT writer_revision;
    UPDATE semantic.identity_public_dirty SET revision=writer_revision
      WHERE partition_no=owner.route/16 AND original=owner.subject_id;
    IF count_visible THEN
      UPDATE semantic.partition_subjects
        SET canonical_generation=canonical_generation+2*extra, visible=visible+1
        WHERE partition_no=owner.route/16;
      IF FOUND THEN PERFORM set_config('semantic.initial_label_subject','',true); END IF;
    ELSE
      UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2*extra
        WHERE partition_no=owner.route/16;
    END IF;
    PERFORM nextval('semantic.search_canonical_generation') FROM generate_series(1::bigint,extra);
    -- The title-input witness already records this transaction's Subject write.
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.capture_canonical_subject_population() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  -- Updating a Subject within its home used to remove and re-add its count.
  -- Both generation increments remain visible at commit, with one row write.
  IF TG_OP='UPDATE' AND OLD.route/16=NEW.route/16 THEN
    UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+2
      WHERE partition_no=NEW.route/16 AND canonical_count>0;
    IF FOUND THEN RETURN NULL; END IF;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    UPDATE semantic.partition_subjects
      SET canonical_count=canonical_count-1,canonical_generation=canonical_generation+1
      WHERE partition_no=OLD.route/16;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    INSERT INTO semantic.partition_subjects(partition_no,canonical_count,canonical_generation)
      VALUES(NEW.route/16,1,1)
      ON CONFLICT(partition_no) DO UPDATE SET canonical_count=partition_subjects.canonical_count+1,
        canonical_generation=partition_subjects.canonical_generation+1;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.create_subject_and_revision(p_route integer, p_subject uuid, p_type text, p_tx uuid, p_facts integer, p_release text, p_labels jsonb, p_actor uuid, p_source jsonb, p_source_home integer, OUT denied boolean, OUT source_revision double precision) RETURNS record
    LANGUAGE plpgsql
    AS $$
DECLARE
  agent_denied boolean;
BEGIN
  IF p_source_home IS NOT NULL THEN
    IF p_source_home<>p_route/16 THEN
      RAISE EXCEPTION 'Book source set does not belong to the Subject home' USING ERRCODE='23514';
    END IF;
    INSERT INTO semantic.record_source_set(partition_no,transaction_id)
      VALUES(p_source_home,p_tx) RETURNING revision::double precision INTO source_revision;
  END IF;

  WITH input AS MATERIALIZED (
    SELECT p_route AS route,p_subject AS subject_id,p_type AS type,
      p_tx AS transaction_id,p_facts AS current_facts,
      p_release AS current_release,p_labels AS labels,
      p_actor AS actor
  ), blocked_agent AS MATERIALIZED (
    SELECT EXISTS (
      SELECT FROM input i
      JOIN semantic.subject s ON (s.route,s.subject_id)=(i.route,i.subject_id)
      JOIN semantic.account_agent_subject a ON (a.route,a.subject_id)=(s.route,s.subject_id)
      WHERE i.actor IS NOT NULL AND s.visibility='visible' AND NOT a.verified AND a.account_id<>i.actor
    ) AS denied
  ), prepared AS MATERIALIZED (
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,
      label.name,CASE WHEN label.name IS NOT NULL THEN
        set_config('semantic.canonical_book_birth',input.subject_id::text,true) END AS canonical_birth
    FROM input
    LEFT JOIN LATERAL (
      SELECT l.body #>> '{}' AS name
      FROM jsonb_to_recordset(input.labels) l(language text,slot_id uuid,log_seq integer,body jsonb)
      WHERE input.type='schema:Book' AND jsonb_typeof(l.body)='string'
      ORDER BY l.language COLLATE "C",l.slot_id DESC,l.log_seq DESC LIMIT 1
    ) label ON true
    WHERE NOT (SELECT blocked_agent.denied FROM blocked_agent)
  ), created AS (
    INSERT INTO semantic.subject
      (route, subject_id, type, recorded_transaction_id, current_facts, current_release, book_birth_lineage, canonical_name)
    SELECT input.route,input.subject_id,input.type,input.transaction_id,input.current_facts,input.current_release,
           CASE WHEN input.type='schema:Book' THEN (
             SELECT core.subject_retention_store_v1()||'/'||restore.restore_generation::text
             FROM dbos.workflow_writer_fence_domain restore WHERE restore.singleton
           ) END,
           CASE WHEN input.canonical_birth IS NOT NULL THEN input.name END
    FROM prepared input
    RETURNING route, subject_id
  ), privacy AS (
    -- A Subject born after generation repair needs a privacy position on its first public read.
    -- Use the same locked Source head as repair, preserving any reduction already recorded for this ID.
    INSERT INTO semantic.public_filter_privacy_subject (partition_no, route, subject_id, owner_epoch, position)
    SELECT h.partition_no, s.route, s.subject_id, h.owner_epoch, h.position
    FROM created s
    JOIN semantic.public_filter_privacy_head h ON h.partition_no = s.route / 16
    JOIN core.partition p ON p.partition_no = h.partition_no AND p.epoch = h.owner_epoch
    WHERE p.write_state = 'active' AND NOT h.population_fenced
    FOR UPDATE OF h
    ON CONFLICT (partition_no, subject_id) DO NOTHING
  )
  SELECT blocked_agent.denied INTO STRICT agent_denied FROM blocked_agent;

  -- Finish Subject and privacy triggers before the initial revision.
  IF NOT agent_denied THEN
    INSERT INTO semantic.revision (route, subject_id, revision, kind, release, recorded_transaction_id, source)
    VALUES (p_route, p_subject, 1, 'create', p_release, p_tx, p_source);
  END IF;
  denied:=agent_denied;
  RETURN;
END;
$$;

CREATE OR REPLACE FUNCTION semantic.commit_record_source_set() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE saved semantic.record_source_set;
BEGIN
 SELECT * INTO STRICT saved FROM semantic.record_source_set
  WHERE partition_no=NEW.partition_no AND transaction_id=NEW.transaction_id;
 IF NOT saved.sealed OR saved.native_xid<>pg_current_xact_id()::text OR NOT EXISTS(
  SELECT 1 FROM editorial.write_basis b WHERE b.partition_no=saved.partition_no AND b.transaction_id=saved.transaction_id
    AND b.xmin=pg_current_xact_id()::xid) THEN
  RAISE EXCEPTION 'Semantic record source set requires a sealed native current command' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION semantic.write_initial_subject_label_body(p_route integer, p_subject uuid, p_tx uuid, p_source_revision integer, p_members jsonb, p_slot uuid, p_log_seq integer, p_language text, p_body jsonb, p_digest text, p_time timestamp with time zone) RETURNS jsonb
    LANGUAGE plpgsql
    AS $$
DECLARE
  home integer := p_route / 16;
  publication jsonb;
  seeded_book boolean := current_setting('semantic.canonical_book_birth',true)=p_subject::text;
  previous_subject text;
  counted boolean := false;
BEGIN
  PERFORM semantic.append_record_source_set(home, p_tx, p_source_revision, p_members);
  IF seeded_book THEN
    previous_subject := current_setting('semantic.initial_label_subject',true);
    PERFORM set_config('semantic.initial_label_subject',p_subject::text,true);
  END IF;
  INSERT INTO semantic.fact (
    route, subject_id, slot_id, log_seq, operation, kind, language, property, statement_id, body,
    recorded_transaction_id, release, relation
  ) VALUES (
    p_route, p_subject, p_slot, p_log_seq, 'assert', 'label', p_language, NULL, NULL, p_body,
    p_tx, NULL, false
  );
  IF seeded_book THEN
    -- The exact canonical label close can take the visible increment with its home update.
    counted := current_setting('semantic.initial_label_subject',true)='';
    PERFORM set_config('semantic.initial_label_subject',coalesce(previous_subject,''),true);
  END IF;
  IF NOT counted THEN
    UPDATE semantic.partition_subjects SET visible = visible + 1 WHERE partition_no = home;
  END IF;
  publication := semantic.record_initial_subject_page_label(
    p_route, p_subject, p_tx::text || ':label:' || p_language, p_language, p_digest, p_time
  );
  -- A retained publication point or dependency returns to the Page owner before sealing.
  IF publication->>'stage' = 'done' THEN
    PERFORM semantic.seal_record_source_set(home, p_tx, p_source_revision);
  END IF;
  RETURN publication;
END;
$$;
