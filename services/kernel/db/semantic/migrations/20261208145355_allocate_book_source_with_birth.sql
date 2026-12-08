-- migrate:up
DROP FUNCTION semantic.create_subject_and_revision(integer, uuid, text, uuid, integer, text, jsonb, uuid, jsonb);

CREATE FUNCTION semantic.create_subject_and_revision(p_route integer, p_subject uuid, p_type text, p_tx uuid, p_facts integer, p_release text, p_labels jsonb, p_actor uuid, p_source jsonb, p_source_home integer, OUT denied boolean, OUT source_revision double precision) RETURNS record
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

-- migrate:down
DROP FUNCTION semantic.create_subject_and_revision(integer, uuid, text, uuid, integer, text, jsonb, uuid, jsonb, integer);

CREATE FUNCTION semantic.create_subject_and_revision(p_route integer, p_subject uuid, p_type text, p_tx uuid, p_facts integer, p_release text, p_labels jsonb, p_actor uuid, p_source jsonb) RETURNS boolean
    LANGUAGE plpgsql
    AS $$
DECLARE
  agent_denied boolean;
BEGIN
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
    WHERE NOT (SELECT denied FROM blocked_agent)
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
  SELECT denied INTO STRICT agent_denied FROM blocked_agent;

  -- Finish Subject and privacy triggers before the initial revision.
  IF NOT agent_denied THEN
    INSERT INTO semantic.revision (route, subject_id, revision, kind, release, recorded_transaction_id, source)
    VALUES (p_route, p_subject, 1, 'create', p_release, p_tx, p_source);
  END IF;
  RETURN agent_denied;
END;
$$;
