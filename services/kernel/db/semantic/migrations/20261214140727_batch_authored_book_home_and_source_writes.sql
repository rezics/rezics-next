-- migrate:up
CREATE OR REPLACE FUNCTION semantic.append_record_source_set(p_home integer, p_tx uuid, p_revision integer, p_input jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; n integer; revisions integer;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 IF jsonb_array_length(p_input)>512 THEN RAISE EXCEPTION 'Semantic source append exceeds 512 inputs'; END IF;
 -- Preserve first insertion order and deduplication. The next command sees
 -- every accepted member, including entries already present on this set.
 INSERT INTO semantic.record_source_set_member(partition_no,transaction_id,unit_key,source_key,kind,
   subject_id,candidate_id,source_revision,document_id,field,language)
 SELECT p_home,p_tx,entry->>'unit',entry->>'key',entry->>'kind',(entry->>'subject')::uuid,
   (entry->>'candidate')::uuid,(entry->>'revision')::integer,(entry->>'document')::uuid,
   entry->>'field',entry->>'language'
 FROM jsonb_array_elements(p_input) WITH ORDINALITY AS input(entry,ordinal)
 ORDER BY ordinal ON CONFLICT DO NOTHING;
 IF EXISTS (
   SELECT FROM jsonb_array_elements(p_input) AS input(entry)
   WHERE NOT EXISTS (
     SELECT FROM semantic.record_source_set_member m
     WHERE m.partition_no=p_home AND m.transaction_id=p_tx
       AND m.source_hash=sha256(convert_to(entry->>'key','UTF8')) AND m.source_key=entry->>'key'
   )
 ) THEN RAISE EXCEPTION 'Semantic source key collision'; END IF;
 -- Count the same units and their distinct prior/current versions together.
 SELECT count(*),max(versions) INTO n,revisions FROM (
  SELECT count(DISTINCT source_revision) versions FROM semantic.record_source_set_member
  WHERE partition_no=p_home AND transaction_id=p_tx GROUP BY unit_key
 ) counted;
 IF n>512 THEN RAISE EXCEPTION 'Semantic command exceeds the existing 512 source-member bound'; END IF;
 IF revisions>2 THEN RAISE EXCEPTION 'Semantic source unit exceeds an old/current pair'; END IF;
END; $$;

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
    -- Only a declared native birth with a complete label batch can
    -- settle its Subject and self-mapping counters at the label transition.
    IF p_type='schema:Book' AND p_actor IS NOT NULL AND jsonb_array_length(p_labels)>0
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
    deferred_home:=current_setting('semantic.book_birth_home',true)=
      owner.subject_id::text||':'||current_setting('semantic.erasure_native_transaction',true)||':mapping';
    seeded_name:=TG_TABLE_NAME='term_head' AND TG_OP='INSERT'
      AND current_setting('semantic.canonical_book_birth',true)=owner.subject_id::text
      AND semantic.close_seeded_book_canonical_name(owner.route,owner.subject_id);
    count_visible:=seeded_name AND initial_label AND owner.changes=1;
    IF deferred_home AND seeded_name IS NOT TRUE THEN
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
    IF deferred_home OR count_visible THEN
      -- The multi-fact path counts visibility when opening its Page. Only
      -- the native label body delegates that increment to this transition.
      UPDATE semantic.partition_subjects
        SET canonical_count=canonical_count+CASE WHEN deferred_home THEN 1 ELSE 0 END,
            canonical_generation=canonical_generation+2*extra+CASE WHEN deferred_home THEN 2 ELSE 0 END,
            visible=visible+CASE WHEN count_visible THEN 1 ELSE 0 END
        WHERE partition_no=owner.route/16;
      IF FOUND THEN
        IF count_visible THEN PERFORM set_config('semantic.initial_label_subject','',true); END IF;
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

-- migrate:down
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

CREATE OR REPLACE FUNCTION semantic.append_record_source_set(p_home integer, p_tx uuid, p_revision integer, p_input jsonb) RETURNS void
    LANGUAGE plpgsql
    AS $$
DECLARE owner semantic.record_source_set; entry jsonb; n integer; revisions integer;
BEGIN
 SELECT * INTO STRICT owner FROM semantic.record_source_set
 WHERE partition_no=p_home AND transaction_id=p_tx AND revision=p_revision FOR UPDATE;
 IF owner.sealed OR owner.native_xid<>pg_current_xact_id()::text THEN
  RAISE EXCEPTION 'Semantic record source set is not building';
 END IF;
 IF jsonb_array_length(p_input)>512 THEN RAISE EXCEPTION 'Semantic source append exceeds 512 inputs'; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(p_input) LOOP
  INSERT INTO semantic.record_source_set_member(partition_no,transaction_id,unit_key,source_key,kind,
    subject_id,candidate_id,source_revision,document_id,field,language)
  VALUES(p_home,p_tx,entry->>'unit',entry->>'key',entry->>'kind',(entry->>'subject')::uuid,
    (entry->>'candidate')::uuid,(entry->>'revision')::integer,(entry->>'document')::uuid,
    entry->>'field',entry->>'language') ON CONFLICT DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM semantic.record_source_set_member WHERE partition_no=p_home AND transaction_id=p_tx
   AND source_hash=sha256(convert_to(entry->>'key','UTF8')) AND source_key=entry->>'key') THEN
   RAISE EXCEPTION 'Semantic source key collision';
  END IF;
 END LOOP;
 SELECT count(DISTINCT unit_key) INTO n FROM semantic.record_source_set_member
 WHERE partition_no=p_home AND transaction_id=p_tx;
 IF n>512 THEN RAISE EXCEPTION 'Semantic command exceeds the existing 512 source-member bound'; END IF;
 -- One old/current pair per actual contribution/document reference or term field/language unit.
 SELECT max(versions) INTO revisions FROM (
  SELECT count(DISTINCT source_revision) versions FROM semantic.record_source_set_member
  WHERE partition_no=p_home AND transaction_id=p_tx GROUP BY unit_key
 ) counted;
 IF revisions>2 THEN RAISE EXCEPTION 'Semantic source unit exceeds an old/current pair'; END IF;
END; $$;
