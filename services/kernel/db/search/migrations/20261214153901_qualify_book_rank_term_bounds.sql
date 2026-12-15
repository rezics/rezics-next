-- migrate:up

-- The two counts bound required terms without storing text or tokens. The opening
-- claim retains its exact demand through the physical handoff. Earlier copies
-- and rank transitions have unknown term capacity and cannot prove exclusion.
ALTER TABLE search.public_filter_pit_claim ADD COLUMN book_rank_term_demand jsonb;
ALTER TABLE search.public_filter_repair_authority ADD COLUMN book_rank_term_history integer[] DEFAULT '{}' NOT NULL
CHECK (cardinality(book_rank_term_history)<=4);

CREATE FUNCTION search.book_rank_term_bound(value jsonb, axis integer) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN search.book_rank_filter_excludes($1) THEN 0
    WHEN jsonb_typeof($1->'terms')='array' AND ($1->'terms'->2) IS NULL
      AND jsonb_typeof($1->'terms'->0)='number' AND ($1->'terms'->>0) ~ '^(0|[1-9][0-9]{0,3})$'
      AND jsonb_typeof($1->'terms'->1)='number' AND ($1->'terms'->>1) ~ '^(0|[1-9][0-9]{0,3})$'
    THEN CASE WHEN ($1->'terms'->>0)::int+($1->'terms'->>1)::int BETWEEN 1 AND 4096
      THEN ($1->'terms'->>$2)::int ELSE 4097 END
    ELSE 4097 END
$_$;

CREATE FUNCTION search.book_rank_term_capacity(prior jsonb, planned jsonb, axis integer) RETURNS integer
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT greatest(search.book_rank_term_bound($1,$3),search.book_rank_term_bound($2,$3))
$_$;

DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy USING gist (prefix, generation, range_merge(search.book_rank_keyword_bounds(book_rank_previous_filter), search.book_rank_keyword_bounds(book_rank_filter)), range_merge(search.book_rank_word_bounds(book_rank_previous_filter), search.book_rank_word_bounds(book_rank_filter)), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 0), search.book_rank_term_capacity(book_rank_previous_filter, book_rank_filter, 1)) WHERE ((kind = 'schema:Book'::text) AND (NOT settled) AND (NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter))));

DROP FUNCTION search.book_rank_pending_candidates(text, bigint, search.book_rank_keyword_multirange, numrange);
CREATE FUNCTION search.book_rank_pending_candidates(prefix text, generation bigint, keywords search.book_rank_keyword_multirange, words numrange, terms jsonb) RETURNS TABLE(previous_filter jsonb, planned_filter jsonb)
    LANGUAGE sql STABLE ROWS 3
    SET enable_seqscan TO 'off'
    SET enable_bitmapscan TO 'off'
    AS $_$
SELECT c.book_rank_previous_filter,c.book_rank_filter
FROM search.discovery_copy c
WHERE (c.prefix,c.generation,c.kind)=($1,$2,'schema:Book')
  AND NOT c.settled
  AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter) AND search.book_rank_filter_excludes(c.book_rank_filter))
  AND range_merge(search.book_rank_keyword_bounds(c.book_rank_previous_filter),search.book_rank_keyword_bounds(c.book_rank_filter)) && $3
  AND range_merge(search.book_rank_word_bounds(c.book_rank_previous_filter),search.book_rank_word_bounds(c.book_rank_filter)) && $4
  AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,0)>=coalesce(($5->>0)::integer,0)
  AND search.book_rank_term_capacity(c.book_rank_previous_filter,c.book_rank_filter,1)>=coalesce(($5->>1)::integer,0)
LIMIT 3
$_$;

CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history,book_rank_term_history)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition],
    ARRAY[search.book_rank_term_capacity($3,$4,0)+8192*search.book_rank_term_capacity($3,$4,1)])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_term_history=excluded.book_rank_term_history||a.book_rank_term_history[1:3],
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

CREATE FUNCTION search.book_rank_term_demand_valid(demand jsonb, request_capture text) RETURNS boolean
    LANGUAGE sql IMMUTABLE PARALLEL SAFE
    AS $_$
  SELECT CASE WHEN jsonb_typeof($1)='array' AND $1->3 IS NULL
    AND jsonb_typeof($1->0)='number' AND ($1->>0) ~ '^(0|[1-9][0-9]{0,3})$'
    AND jsonb_typeof($1->1)='number' AND ($1->>1) ~ '^(0|[1-9][0-9]{0,3})$'
    AND $1->>2=encode(sha256(convert_to($2,'UTF8')),'hex')
  THEN ($1->>0)::integer+($1->>1)::integer BETWEEN 1 AND 4096 ELSE false END
$_$;

DROP FUNCTION search.discovery_book_rank_registered_cut(text, text, text, text);
CREATE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text, request_capture text, demand jsonb DEFAULT NULL::jsonb) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $_$
WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$')),
allocation AS MATERIALIZED (
  SELECT g.prefix,g.generation,g.incarnation,
    core.subject_retention_store_v1()||'/'||restore.restore_generation::text||'/book-facets-v1' AS lineage
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
), scope AS MATERIALIZED (
  SELECT a.prefix,a.generation,CASE WHEN $4::text IS NULL THEN search.book_rank_registered_predicate($3)
    ELSE (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($4, true) shape) END AS predicate
  FROM allocation a WHERE EXISTS (
    SELECT FROM search.discovery_copy c WHERE (c.prefix,c.generation,c.kind)=(a.prefix,a.generation,'schema:Book')
      AND NOT c.settled AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter)
        AND search.book_rank_filter_excludes(c.book_rank_filter))
  )
), operands AS MATERIALIZED (
  SELECT s.*,
    (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(s.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM scope s CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,gte}')='number'
      THEN (s.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,lte}')='number'
      THEN (s.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE s.predicate IS NOT NULL
), candidates AS MATERIALIZED (
  SELECT c.* FROM operands s
  CROSS JOIN LATERAL search.book_rank_pending_candidates(s.prefix,s.generation,s.keywords,s.words,$5) c
  WHERE s.keywords IS NOT NULL
), classifiable AS MATERIALIZED (
  SELECT predicate FROM operands
  WHERE keywords IS NOT NULL AND (SELECT count(*) FROM candidates)<=2
)
SELECT jsonb_build_object('allocation',a.incarnation::text,'lineage',a.lineage,'lanes',(
    SELECT jsonb_agg(coalesce(l.book_rank_tip,0)::text ORDER BY lane.number)
    FROM generate_series(0,3) lane(number)
    LEFT JOIN search.public_filter_repair_authority l ON (l.physical_target,l.lane)=($1,lane.number)
  )) || CASE WHEN $5 IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('demand',$5) END
     || CASE WHEN $5 IS NOT NULL OR s.prefix IS NOT NULL THEN '{"scope":true}'::jsonb ELSE '{}'::jsonb END
FROM allocation a LEFT JOIN scope s USING(prefix,generation)
WHERE ($5 IS NULL OR search.book_rank_term_demand_valid($5,$4))
  AND (s.prefix IS NULL OR EXISTS (
  SELECT FROM classifiable r WHERE NOT EXISTS (
    SELECT FROM candidates c WHERE (search.book_rank_filter_excludes(c.previous_filter,r.predicate)
      AND search.book_rank_filter_excludes(c.planned_filter,r.predicate)) IS NOT TRUE
  )
))
$_$;

CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb, request_capture text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
WITH comparable AS MATERIALIZED (
  SELECT CASE WHEN $5::text IS NULL THEN search.book_rank_registered_predicate($2)
    ELSE (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($5, true) shape) END AS predicate
  WHERE ($3->'demand') IS NOT DISTINCT FROM ($4->'demand')
    AND ($3->'demand' IS NULL OR search.book_rank_term_demand_valid($3->'demand',$5))
    AND $3->>'allocation'=$4->>'allocation' AND $3->>'lineage'=$4->>'lineage'
    AND jsonb_array_length($3->'lanes')=4 AND jsonb_array_length($4->'lanes')=4
), operands AS MATERIALIZED (
  SELECT (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(c.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM comparable c CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,gte}')='number'
      THEN (c.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,lte}')='number'
      THEN (c.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE c.predicate IS NOT NULL
), lanes AS MATERIALIZED (
  SELECT lane.number,
    CASE WHEN pg_input_is_valid($3->'lanes'->>lane.number,'bigint')
      THEN ($3->'lanes'->>lane.number)::bigint END AS since,
    CASE WHEN pg_input_is_valid($4->'lanes'->>lane.number,'bigint')
      THEN ($4->'lanes'->>lane.number)::bigint END AS through
  FROM generate_series(0,3) lane(number)
)
SELECT EXISTS (
  SELECT FROM operands o WHERE o.keywords IS NOT NULL AND NOT EXISTS (
    SELECT FROM lanes l
    LEFT JOIN search.public_filter_repair_authority a ON (a.physical_target,a.lane)=($1,l.number)
    WHERE (l.since=l.through OR (
      a.book_rank_tip=l.through AND l.since>=a.book_rank_floor AND l.since<l.through
      AND (SELECT min(e.previous_tip)=l.since AND max(e.tip)=l.through
        AND bool_and((e.next_from IS NULL OR e.tip=e.next_from) AND e.previous_tip<e.tip
          AND (((NOT (e.previous_keywords && o.keywords AND e.previous_words && o.words)) IS TRUE
            AND (NOT (e.planned_keywords && o.keywords AND e.planned_words && o.words)) IS TRUE)
            OR (e.capacity%8192<($3#>>'{demand,0}')::integer OR e.capacity/8192<($3#>>'{demand,1}')::integer) IS TRUE))
        FROM (
          SELECT h.*,a.book_rank_term_history[h.ordinality] AS capacity,lag(h.previous_tip) OVER (ORDER BY h.tip DESC) AS next_from
          FROM unnest(a.book_rank_history) WITH ORDINALITY h WHERE h.tip>l.since
        ) e) IS TRUE
    )) IS NOT TRUE
  )
)
$_$;

DROP FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean);
CREATE FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean, jsonb DEFAULT NULL::jsonb) RETURNS TABLE(consumer text, cut jsonb)
    LANGUAGE sql
    AS $_$
WITH eligible AS MATERIALIZED (
  SELECT c.bootstrap,c.deadline,r.consumer,t.physical_target,t.incarnation,b.book_request_capture
  FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN core.partition p USING(partition_no)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
    AND b.state='begun' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
    AND b.snapshot_kind='pit' AND b.consumer=$3 AND p.epoch=b.owner_epoch AND p.write_state='active'
    AND c.state='new' AND c.deadline>$4
    AND (($7::text IS NOT NULL AND c.consumer_work IS NULL) OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
    AND r.state='active' AND r.consumer=$5 AND t.incarnation=$6
    AND (b.book_request_capture IS NULL OR semantic.discovery_book_request_parent_current(
      r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication))
  FOR UPDATE OF c
), qualified AS MATERIALIZED (
  SELECT *,CASE WHEN $8 THEN search.discovery_book_rank_registered_cut(physical_target,incarnation,consumer,book_request_capture,$9)
      ELSE search.discovery_book_rank_copy_cut(physical_target,incarnation) END AS cut FROM eligible
  WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
), opened AS (
  UPDATE search.public_filter_pit_claim c SET state='opening',book_rank_term_demand=q.cut->'demand',consumer_work=coalesce($7::text,c.consumer_work)
  FROM qualified q
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,q.bootstrap) AND c.state='new' AND q.cut IS NOT NULL
  RETURNING q.consumer,q.cut
)
SELECT consumer,cut FROM opened
UNION ALL SELECT NULL,NULL FROM qualified WHERE cut IS NULL
$_$;

CREATE OR REPLACE FUNCTION search.retain_serving_filter_pits(text, text, jsonb) RETURNS TABLE(id text, reference_token uuid, rank_scoped boolean, rank_history_used boolean)
    LANGUAGE plpgsql
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
#variable_conflict use_column
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION USING ERRCODE='PFT01', MESSAGE='PIT retention requires a fresh publication snapshot';
  END IF;

  -- The write must take its own snapshot after publication releases this lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended($1,741));
  RETURN QUERY
  WITH input(physical,incarnation,claims,now_ms) AS (
    VALUES ($1,$2,$3,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  ),
  target AS MATERIALIZED (
    SELECT t.partition_no,t.physical_target FROM input,search.lock_retained_copy_target(0,input.physical) t
    WHERE t.incarnation=input.incarnation AND NOT EXISTS (
      SELECT 1 FROM search.identity_writer_gate g
      WHERE g.partition_no=0 AND g.physical_target=input.physical AND g.publication_fence IS NOT NULL
    )
  ), registered AS MATERIALIZED (
    SELECT t.partition_no,i.*,b.book_request_capture AS retained_capture,r.definition AS registered_definition
    FROM input CROSS JOIN target t
    JOIN search.public_filter_registration r USING(partition_no,physical_target)
    JOIN jsonb_to_recordset(input.claims) AS i(registration text,bootstrap uuid,observation text,
      consumer text,queried text,covered text,expires bigint,hash text,pit text,previous_work text,retained_work text,
      book_rank_copy_cut jsonb,require_book_rank boolean,allow_rank_history boolean,
      reference_token uuid,reference_deadline bigint,request_capture text,adoption jsonb)
      ON i.registration=r.id AND i.consumer=r.consumer
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(t.partition_no,i.bootstrap)
    WHERE r.state='active' AND b.book_request_capture IS NOT DISTINCT FROM i.request_capture
      AND (b.book_request_capture IS NULL OR (i.require_book_rank AND i.observation='0:'||b.bootstrap::text
        AND semantic.discovery_book_request_parent_current(
          input.physical,input.incarnation,r.id,b.read_definition,b.coverage_publication)))
    ORDER BY r.id,i.bootstrap FOR SHARE OF r
  ), current_book_rank AS MATERIALIZED (
    SELECT search.discovery_book_rank_copy_cut(input.physical,input.incarnation) AS cut
    FROM input WHERE EXISTS (
      SELECT FROM registered WHERE book_rank_copy_cut IS NOT NULL
        AND (book_rank_copy_cut->'scope'='true'::jsonb) IS NOT TRUE
    )
  ), ranked AS MATERIALIZED (
    SELECT r.*,CASE
      WHEN r.book_rank_copy_cut->'scope'='true'::jsonb
        THEN search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture,r.book_rank_copy_cut->'demand')
      WHEN r.book_rank_copy_cut IS NOT NULL THEN (SELECT cut FROM current_book_rank)
    END AS current_rank
    FROM registered r CROSS JOIN input
  ), changed AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.allow_rank_history AND r.book_rank_copy_cut IS NOT NULL
        AND r.book_rank_copy_cut IS DISTINCT FROM r.current_rank
      THEN CASE WHEN r.book_rank_copy_cut->'scope'='true'::jsonb THEN r.current_rank
        ELSE search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture,r.book_rank_copy_cut->'demand') END
    END AS terminal_rank
    FROM ranked r CROSS JOIN input
  ), qualified AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.book_rank_copy_cut=r.current_rank THEN r.current_rank
      WHEN r.terminal_rank IS NOT NULL AND search.discovery_book_pit_open_excludes(
        input.physical,r.consumer,r.book_rank_copy_cut,r.terminal_rank,r.retained_capture
      ) THEN r.terminal_rank
    END AS retained_rank
    FROM changed r CROSS JOIN input
  ), book_handoff_locked AS MATERIALIZED (
    SELECT i.partition_no,i.bootstrap,a.work,least(c.deadline,i.expires,i.reference_deadline) AS expires
    FROM qualified i CROSS JOIN input
    CROSS JOIN LATERAL jsonb_to_record(i.adoption) AS a(work text,source_consumer text,read_definition uuid,
      publication uuid,generation bigint,release_digest text,capture text,dependency_keys jsonb,
      route_digest text,source_id uuid,configuration uuid,registered_definition text)
    -- Lock the opening claim before the Source row, as in the separate retention and handoff.
    JOIN LATERAL (
      SELECT c.partition_no,c.bootstrap,c.deadline FROM search.public_filter_pit_claim c
      WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
        AND c.state='opening' AND c.deadline=i.reference_deadline
        AND c.consumer_work=i.previous_work
      FOR UPDATE
    ) c ON true
    JOIN LATERAL (
      SELECT b.partition_no,b.read_definition,b.owner_epoch
      FROM semantic.public_filter_bootstrap b
      WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
        AND b.state='begun' AND b.queried IS NULL AND b.snapshot_kind='pit' AND b.publication_job IS NULL
        AND b.book_withdrawals IS NULL AND b.book_request_capture=i.request_capture
        AND (b.consumer,b.read_definition,b.coverage_publication,b.coverage_generation)
          =(a.source_consumer,a.read_definition,a.publication,a.generation)
      FOR UPDATE
    ) b ON true
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
    JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(d.partition_no,d.source_id,d.configuration)
    JOIN core.partition p ON (p.partition_no,p.epoch,p.write_state)=(s.partition_no,s.owner_epoch,'active')
    WHERE i.adoption IS NOT NULL AND jsonb_array_length(input.claims)=1
      AND i.require_book_rank AND i.retained_rank IS NOT NULL AND i.reference_token IS NOT NULL
      AND i.expires IS NOT NULL AND i.observation='0:'||i.bootstrap::text AND a.work IS NOT NULL
      AND p.epoch=b.owner_epoch AND d.discovery_book_domain IS NOT NULL
      AND (d.release_digest,d.capture,d.dependency_keys)=(a.release_digest,a.capture,a.dependency_keys)
      AND (s.route_digest,s.source_id,s.configuration)=(a.route_digest,a.source_id,a.configuration)
      AND i.registered_definition=a.registered_definition
      AND (EXISTS (SELECT FROM semantic.definition_release WHERE route=0 AND digest=a.release_digest)
        OR EXISTS (SELECT FROM semantic.release_composite WHERE digest=a.release_digest))
  ), book_handoff AS MATERIALIZED (
    SELECT * FROM book_handoff_locked
    WHERE expires>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  ), claimed AS (
    UPDATE search.public_filter_pit_claim c
    SET state=CASE WHEN i.adoption IS NULL THEN 'retained' ELSE 'handed' END,
      consumer_work=CASE WHEN i.adoption IS NULL THEN coalesce(i.retained_work,c.consumer_work) END
    FROM input,qualified i LEFT JOIN book_handoff a USING(partition_no,bootstrap),semantic.public_filter_bootstrap b
    WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
      AND c.book_rank_term_demand IS NOT DISTINCT FROM i.book_rank_copy_cut->'demand'
      AND c.state='opening' AND c.consumer_work IS NOT NULL AND c.deadline>input.now_ms
      AND CASE WHEN i.adoption IS NOT NULL THEN a.bootstrap IS NOT NULL AND i.previous_work=c.consumer_work
        ELSE (i.previous_work IS NULL AND i.retained_work IS NULL)
          OR (i.previous_work=c.consumer_work AND i.retained_work IS NOT NULL) END
      AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun'
      AND b.snapshot_kind='pit' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
      AND b.publication_job IS NULL
      AND (i.reference_token IS NULL OR (i.require_book_rank AND i.expires>input.now_ms AND i.reference_deadline>input.now_ms))
      AND (i.require_book_rank IS NOT TRUE OR i.retained_rank IS NOT NULL)
    RETURNING c.partition_no,c.bootstrap
  ), adopted AS (
    UPDATE semantic.public_filter_bootstrap b SET state='adopted',queried=i.observation
    FROM claimed c JOIN qualified i USING(partition_no,bootstrap) JOIN book_handoff a USING(partition_no,bootstrap)
    WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
    RETURNING b.partition_no,b.bootstrap,a.work
  ), retained AS (
    INSERT INTO search.public_filter_observation(
      partition_no,observation,registration,queried,covered,expires_at,state,book_rank_copy_cut,consumer_work,consumer_bootstrap)
    SELECT i.partition_no,i.observation,i.registration,i.queried,i.covered,i.expires,'open',
      i.retained_rank,a.work,CASE WHEN a.bootstrap IS NOT NULL THEN i.observation END
      FROM claimed c JOIN qualified i USING(partition_no,bootstrap) LEFT JOIN adopted a USING(partition_no,bootstrap)
    WHERE i.adoption IS NULL OR a.bootstrap IS NOT NULL
    RETURNING partition_no,observation,book_rank_copy_cut
  ), owned AS (
    INSERT INTO search.public_filter_pit(partition_no,observation,id,locator,state)
    SELECT o.partition_no,o.observation,i.hash,i.pit,'owned'
      FROM retained o JOIN registered i USING(partition_no,observation)
    RETURNING partition_no,observation
  ), referenced AS (
    INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
    SELECT o.partition_no,o.observation,i.reference_token,least(i.reference_deadline,input.now_ms+300000)
      FROM owned o JOIN retained r USING(partition_no,observation)
      JOIN registered i USING(partition_no,observation) CROSS JOIN input
    WHERE i.reference_token IS NOT NULL AND r.book_rank_copy_cut IS NOT NULL
    RETURNING partition_no,observation,token
  )
  SELECT o.observation AS id,f.token AS reference_token,
    r.book_rank_copy_cut->'scope'='true'::jsonb AS rank_scoped,
    (q.terminal_rank IS NOT NULL AND q.current_rank IS DISTINCT FROM q.book_rank_copy_cut) AS rank_history_used
  FROM owned o JOIN retained r USING(partition_no,observation) JOIN qualified q USING(partition_no,observation)
  LEFT JOIN referenced f USING(partition_no,observation);
END
$_$;

-- migrate:down

CREATE OR REPLACE FUNCTION search.retain_serving_filter_pits(text, text, jsonb) RETURNS TABLE(id text, reference_token uuid, rank_scoped boolean, rank_history_used boolean)
    LANGUAGE plpgsql
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
#variable_conflict use_column
BEGIN
  IF current_setting('transaction_isolation') NOT IN ('read committed','read uncommitted') THEN
    RAISE EXCEPTION USING ERRCODE='PFT01', MESSAGE='PIT retention requires a fresh publication snapshot';
  END IF;

  -- The write must take its own snapshot after publication releases this lock.
  PERFORM pg_advisory_xact_lock_shared(hashtextextended($1,741));
  RETURN QUERY
  WITH input(physical,incarnation,claims,now_ms) AS (
    VALUES ($1,$2,$3,floor(extract(epoch FROM clock_timestamp())*1000)::bigint)
  ),
  target AS MATERIALIZED (
    SELECT t.partition_no,t.physical_target FROM input,search.lock_retained_copy_target(0,input.physical) t
    WHERE t.incarnation=input.incarnation AND NOT EXISTS (
      SELECT 1 FROM search.identity_writer_gate g
      WHERE g.partition_no=0 AND g.physical_target=input.physical AND g.publication_fence IS NOT NULL
    )
  ), registered AS MATERIALIZED (
    SELECT t.partition_no,i.*,b.book_request_capture AS retained_capture,r.definition AS registered_definition
    FROM input CROSS JOIN target t
    JOIN search.public_filter_registration r USING(partition_no,physical_target)
    JOIN jsonb_to_recordset(input.claims) AS i(registration text,bootstrap uuid,observation text,
      consumer text,queried text,covered text,expires bigint,hash text,pit text,previous_work text,retained_work text,
      book_rank_copy_cut jsonb,require_book_rank boolean,allow_rank_history boolean,
      reference_token uuid,reference_deadline bigint,request_capture text,adoption jsonb)
      ON i.registration=r.id AND i.consumer=r.consumer
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(t.partition_no,i.bootstrap)
    WHERE r.state='active' AND b.book_request_capture IS NOT DISTINCT FROM i.request_capture
      AND (b.book_request_capture IS NULL OR (i.require_book_rank AND i.observation='0:'||b.bootstrap::text
        AND semantic.discovery_book_request_parent_current(
          input.physical,input.incarnation,r.id,b.read_definition,b.coverage_publication)))
    ORDER BY r.id,i.bootstrap FOR SHARE OF r
  ), current_book_rank AS MATERIALIZED (
    SELECT search.discovery_book_rank_copy_cut(input.physical,input.incarnation) AS cut
    FROM input WHERE EXISTS (
      SELECT FROM registered WHERE book_rank_copy_cut IS NOT NULL
        AND (book_rank_copy_cut->'scope'='true'::jsonb) IS NOT TRUE
    )
  ), ranked AS MATERIALIZED (
    SELECT r.*,CASE
      WHEN r.book_rank_copy_cut->'scope'='true'::jsonb
        THEN search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture)
      WHEN r.book_rank_copy_cut IS NOT NULL THEN (SELECT cut FROM current_book_rank)
    END AS current_rank
    FROM registered r CROSS JOIN input
  ), changed AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.allow_rank_history AND r.book_rank_copy_cut IS NOT NULL
        AND r.book_rank_copy_cut IS DISTINCT FROM r.current_rank
      THEN CASE WHEN r.book_rank_copy_cut->'scope'='true'::jsonb THEN r.current_rank
        ELSE search.discovery_book_rank_registered_cut(input.physical,input.incarnation,r.consumer,r.retained_capture) END
    END AS terminal_rank
    FROM ranked r CROSS JOIN input
  ), qualified AS MATERIALIZED (
    SELECT r.*,CASE WHEN r.book_rank_copy_cut=r.current_rank THEN r.current_rank
      WHEN r.terminal_rank IS NOT NULL AND search.discovery_book_pit_open_excludes(
        input.physical,r.consumer,r.book_rank_copy_cut,r.terminal_rank,r.retained_capture
      ) THEN r.terminal_rank
    END AS retained_rank
    FROM changed r CROSS JOIN input
  ), book_handoff_locked AS MATERIALIZED (
    SELECT i.partition_no,i.bootstrap,a.work,least(c.deadline,i.expires,i.reference_deadline) AS expires
    FROM qualified i CROSS JOIN input
    CROSS JOIN LATERAL jsonb_to_record(i.adoption) AS a(work text,source_consumer text,read_definition uuid,
      publication uuid,generation bigint,release_digest text,capture text,dependency_keys jsonb,
      route_digest text,source_id uuid,configuration uuid,registered_definition text)
    -- Lock the opening claim before the Source row, as in the separate retention and handoff.
    JOIN LATERAL (
      SELECT c.partition_no,c.bootstrap,c.deadline FROM search.public_filter_pit_claim c
      WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
        AND c.state='opening' AND c.deadline=i.reference_deadline
        AND c.consumer_work=i.previous_work
      FOR UPDATE
    ) c ON true
    JOIN LATERAL (
      SELECT b.partition_no,b.read_definition,b.owner_epoch
      FROM semantic.public_filter_bootstrap b
      WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
        AND b.state='begun' AND b.queried IS NULL AND b.snapshot_kind='pit' AND b.publication_job IS NULL
        AND b.book_withdrawals IS NULL AND b.book_request_capture=i.request_capture
        AND (b.consumer,b.read_definition,b.coverage_publication,b.coverage_generation)
          =(a.source_consumer,a.read_definition,a.publication,a.generation)
      FOR UPDATE
    ) b ON true
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
    JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(d.partition_no,d.source_id,d.configuration)
    JOIN core.partition p ON (p.partition_no,p.epoch,p.write_state)=(s.partition_no,s.owner_epoch,'active')
    WHERE i.adoption IS NOT NULL AND jsonb_array_length(input.claims)=1
      AND i.require_book_rank AND i.retained_rank IS NOT NULL AND i.reference_token IS NOT NULL
      AND i.expires IS NOT NULL AND i.observation='0:'||i.bootstrap::text AND a.work IS NOT NULL
      AND p.epoch=b.owner_epoch AND d.discovery_book_domain IS NOT NULL
      AND (d.release_digest,d.capture,d.dependency_keys)=(a.release_digest,a.capture,a.dependency_keys)
      AND (s.route_digest,s.source_id,s.configuration)=(a.route_digest,a.source_id,a.configuration)
      AND i.registered_definition=a.registered_definition
      AND (EXISTS (SELECT FROM semantic.definition_release WHERE route=0 AND digest=a.release_digest)
        OR EXISTS (SELECT FROM semantic.release_composite WHERE digest=a.release_digest))
  ), book_handoff AS MATERIALIZED (
    SELECT * FROM book_handoff_locked
    WHERE expires>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  ), claimed AS (
    UPDATE search.public_filter_pit_claim c
    SET state=CASE WHEN i.adoption IS NULL THEN 'retained' ELSE 'handed' END,
      consumer_work=CASE WHEN i.adoption IS NULL THEN coalesce(i.retained_work,c.consumer_work) END
    FROM input,qualified i LEFT JOIN book_handoff a USING(partition_no,bootstrap),semantic.public_filter_bootstrap b
    WHERE (c.partition_no,c.registration,c.bootstrap)=(i.partition_no,i.registration,i.bootstrap)
      AND c.state='opening' AND c.consumer_work IS NOT NULL AND c.deadline>input.now_ms
      AND CASE WHEN i.adoption IS NOT NULL THEN a.bootstrap IS NOT NULL AND i.previous_work=c.consumer_work
        ELSE (i.previous_work IS NULL AND i.retained_work IS NULL)
          OR (i.previous_work=c.consumer_work AND i.retained_work IS NOT NULL) END
      AND (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap) AND b.state='begun'
      AND b.snapshot_kind='pit' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
      AND b.publication_job IS NULL
      AND (i.reference_token IS NULL OR (i.require_book_rank AND i.expires>input.now_ms AND i.reference_deadline>input.now_ms))
      AND (i.require_book_rank IS NOT TRUE OR i.retained_rank IS NOT NULL)
    RETURNING c.partition_no,c.bootstrap
  ), adopted AS (
    UPDATE semantic.public_filter_bootstrap b SET state='adopted',queried=i.observation
    FROM claimed c JOIN qualified i USING(partition_no,bootstrap) JOIN book_handoff a USING(partition_no,bootstrap)
    WHERE (b.partition_no,b.bootstrap)=(c.partition_no,c.bootstrap)
    RETURNING b.partition_no,b.bootstrap,a.work
  ), retained AS (
    INSERT INTO search.public_filter_observation(
      partition_no,observation,registration,queried,covered,expires_at,state,book_rank_copy_cut,consumer_work,consumer_bootstrap)
    SELECT i.partition_no,i.observation,i.registration,i.queried,i.covered,i.expires,'open',
      i.retained_rank,a.work,CASE WHEN a.bootstrap IS NOT NULL THEN i.observation END
      FROM claimed c JOIN qualified i USING(partition_no,bootstrap) LEFT JOIN adopted a USING(partition_no,bootstrap)
    WHERE i.adoption IS NULL OR a.bootstrap IS NOT NULL
    RETURNING partition_no,observation,book_rank_copy_cut
  ), owned AS (
    INSERT INTO search.public_filter_pit(partition_no,observation,id,locator,state)
    SELECT o.partition_no,o.observation,i.hash,i.pit,'owned'
      FROM retained o JOIN registered i USING(partition_no,observation)
    RETURNING partition_no,observation
  ), referenced AS (
    INSERT INTO search.public_filter_reference(partition_no,observation,token,expires_at)
    SELECT o.partition_no,o.observation,i.reference_token,least(i.reference_deadline,input.now_ms+300000)
      FROM owned o JOIN retained r USING(partition_no,observation)
      JOIN registered i USING(partition_no,observation) CROSS JOIN input
    WHERE i.reference_token IS NOT NULL AND r.book_rank_copy_cut IS NOT NULL
    RETURNING partition_no,observation,token
  )
  SELECT o.observation AS id,f.token AS reference_token,
    r.book_rank_copy_cut->'scope'='true'::jsonb AS rank_scoped,
    (q.terminal_rank IS NOT NULL AND q.current_rank IS DISTINCT FROM q.book_rank_copy_cut) AS rank_history_used
  FROM owned o JOIN retained r USING(partition_no,observation) JOIN qualified q USING(partition_no,observation)
  LEFT JOIN referenced f USING(partition_no,observation);
END
$_$;

DROP FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean, jsonb);
CREATE FUNCTION search.open_ranked_book_pit_claim(text, uuid, text, bigint, text, text, text, boolean) RETURNS TABLE(consumer text, cut jsonb)
    LANGUAGE sql
    AS $_$
WITH eligible AS MATERIALIZED (
  SELECT c.bootstrap,c.deadline,r.consumer,t.physical_target,t.incarnation,b.book_request_capture
  FROM search.public_filter_pit_claim c
  JOIN semantic.public_filter_bootstrap b USING(partition_no,bootstrap)
  JOIN core.partition p USING(partition_no)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(c.partition_no,c.registration)
  JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,$2)
    AND b.state='begun' AND b.queried IS NULL AND b.coverage_publication IS NOT NULL
    AND b.snapshot_kind='pit' AND b.consumer=$3 AND p.epoch=b.owner_epoch AND p.write_state='active'
    AND c.state='new' AND c.deadline>$4
    AND (($7::text IS NOT NULL AND c.consumer_work IS NULL) OR ($7::text IS NULL AND c.consumer_work IS NOT NULL))
    AND r.state='active' AND r.consumer=$5 AND t.incarnation=$6
    AND (b.book_request_capture IS NULL OR semantic.discovery_book_request_parent_current(
      r.physical_target,t.incarnation,r.id,b.read_definition,b.coverage_publication))
  FOR UPDATE OF c
), qualified AS MATERIALIZED (
  SELECT *,CASE WHEN $8 THEN search.discovery_book_rank_registered_cut(physical_target,incarnation,consumer,book_request_capture)
      ELSE search.discovery_book_rank_copy_cut(physical_target,incarnation) END AS cut FROM eligible
  WHERE deadline>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
), opened AS (
  UPDATE search.public_filter_pit_claim c SET state='opening',consumer_work=coalesce($7::text,c.consumer_work)
  FROM qualified q
  WHERE (c.partition_no,c.registration,c.bootstrap)=(0,$1,q.bootstrap) AND c.state='new' AND q.cut IS NOT NULL
  RETURNING q.consumer,q.cut
)
SELECT consumer,cut FROM opened
UNION ALL SELECT NULL,NULL FROM qualified WHERE cut IS NULL
$_$;

CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb, request_capture text) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
WITH comparable AS MATERIALIZED (
  SELECT CASE WHEN $5::text IS NULL THEN search.book_rank_registered_predicate($2)
    ELSE (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($5, true) shape) END AS predicate
  WHERE $3->>'allocation'=$4->>'allocation' AND $3->>'lineage'=$4->>'lineage'
    AND jsonb_array_length($3->'lanes')=4 AND jsonb_array_length($4->'lanes')=4
), operands AS MATERIALIZED (
  SELECT (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(c.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM comparable c CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,gte}')='number'
      THEN (c.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(c.predicate#>'{wordCount,lte}')='number'
      THEN (c.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE c.predicate IS NOT NULL
), lanes AS MATERIALIZED (
  SELECT lane.number,
    CASE WHEN pg_input_is_valid($3->'lanes'->>lane.number,'bigint')
      THEN ($3->'lanes'->>lane.number)::bigint END AS since,
    CASE WHEN pg_input_is_valid($4->'lanes'->>lane.number,'bigint')
      THEN ($4->'lanes'->>lane.number)::bigint END AS through
  FROM generate_series(0,3) lane(number)
)
SELECT EXISTS (
  SELECT FROM operands o WHERE o.keywords IS NOT NULL AND NOT EXISTS (
    SELECT FROM lanes l
    LEFT JOIN search.public_filter_repair_authority a ON (a.physical_target,a.lane)=($1,l.number)
    WHERE (l.since=l.through OR (
      a.book_rank_tip=l.through AND l.since>=a.book_rank_floor AND l.since<l.through
      AND (SELECT min(e.previous_tip)=l.since AND max(e.tip)=l.through
        AND bool_and((e.next_from IS NULL OR e.tip=e.next_from) AND e.previous_tip<e.tip
          AND (NOT (e.previous_keywords && o.keywords AND e.previous_words && o.words)) IS TRUE
          AND (NOT (e.planned_keywords && o.keywords AND e.planned_words && o.words)) IS TRUE)
        FROM (
          SELECT h.*,lag(h.previous_tip) OVER (ORDER BY h.tip DESC) AS next_from
          FROM unnest(a.book_rank_history) h WHERE h.tip>l.since
        ) e) IS TRUE
    )) IS NOT TRUE
  )
)
$_$;

DROP FUNCTION search.discovery_book_rank_registered_cut(text, text, text, text, jsonb);
CREATE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text, request_capture text) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $_$
WITH name(parts) AS (SELECT regexp_match($1,'^(.+)discovery-g([1-9][0-9]*)$')),
allocation AS MATERIALIZED (
  SELECT g.prefix,g.generation,g.incarnation,
    core.subject_retention_store_v1()||'/'||restore.restore_generation::text||'/book-facets-v1' AS lineage
  FROM name
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid)=
    (0,name.parts[1],CASE WHEN pg_input_is_valid(name.parts[2],'bigint') THEN name.parts[2]::bigint END,$2)
  JOIN dbos.workflow_writer_fence_domain restore ON restore.singleton
  WHERE g.state IN ('ready','active','retiring')
    AND NOT EXISTS (SELECT FROM search.identity_receiving_native_pending p WHERE p.physical_target=$1)
), scope AS MATERIALIZED (
  SELECT a.prefix,a.generation,CASE WHEN $4::text IS NULL THEN search.book_rank_registered_predicate($3)
    ELSE (SELECT shape.rank_predicate FROM semantic.discovery_book_view_shape($4, true) shape) END AS predicate
  FROM allocation a WHERE EXISTS (
    SELECT FROM search.discovery_copy c WHERE (c.prefix,c.generation,c.kind)=(a.prefix,a.generation,'schema:Book')
      AND NOT c.settled AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter)
        AND search.book_rank_filter_excludes(c.book_rank_filter))
  )
), operands AS MATERIALIZED (
  SELECT s.*,
    (SELECT range_agg(search.book_rank_keyword_range(tag::uuid,tag::uuid,'[]'))
      FROM jsonb_array_elements_text(s.predicate->'keywords') tag) AS keywords,
    CASE WHEN (w.lo<=w.hi) IS NOT FALSE THEN numrange(w.lo,w.hi,'[]') ELSE numrange(NULL,NULL) END AS words
  FROM scope s CROSS JOIN LATERAL (
    SELECT CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,gte}')='number'
      THEN (s.predicate#>>'{wordCount,gte}')::numeric END AS lo,
      CASE WHEN jsonb_typeof(s.predicate#>'{wordCount,lte}')='number'
      THEN (s.predicate#>>'{wordCount,lte}')::numeric END AS hi
  ) w WHERE s.predicate IS NOT NULL
), candidates AS MATERIALIZED (
  SELECT c.* FROM operands s
  CROSS JOIN LATERAL search.book_rank_pending_candidates(s.prefix,s.generation,s.keywords,s.words) c
  WHERE s.keywords IS NOT NULL
), classifiable AS MATERIALIZED (
  SELECT predicate FROM operands
  WHERE keywords IS NOT NULL AND (SELECT count(*) FROM candidates)<=2
)
SELECT jsonb_build_object('allocation',a.incarnation::text,'lineage',a.lineage,'lanes',(
    SELECT jsonb_agg(coalesce(l.book_rank_tip,0)::text ORDER BY lane.number)
    FROM generate_series(0,3) lane(number)
    LEFT JOIN search.public_filter_repair_authority l ON (l.physical_target,l.lane)=($1,lane.number)
  )) || CASE WHEN s.prefix IS NOT NULL THEN '{"scope":true}'::jsonb ELSE '{}'::jsonb END
FROM allocation a LEFT JOIN scope s USING(prefix,generation)
WHERE s.prefix IS NULL OR EXISTS (
  SELECT FROM classifiable r WHERE NOT EXISTS (
    SELECT FROM candidates c WHERE (search.book_rank_filter_excludes(c.previous_filter,r.predicate)
      AND search.book_rank_filter_excludes(c.planned_filter,r.predicate)) IS NOT TRUE
  )
)
$_$;

DROP FUNCTION search.book_rank_term_demand_valid(jsonb, text);

CREATE OR REPLACE FUNCTION search.record_discovery_book_rank(target text, home integer, previous_filter jsonb, planned_filter jsonb) RETURNS bigint
    LANGUAGE sql
    AS $_$
  INSERT INTO search.public_filter_repair_authority AS a
    (physical_target,lane,revision,book_rank_tip,book_rank_history)
  VALUES ($1,$2%4,1,1,ARRAY[ROW(0,1,
    search.book_rank_keyword_bounds($3),search.book_rank_word_bounds($3),
    search.book_rank_keyword_bounds($4),search.book_rank_word_bounds($4))::search.book_rank_transition])
  ON CONFLICT (physical_target,lane) DO UPDATE SET
    revision=a.revision+1,book_rank_tip=a.revision+1,
    book_rank_history=ARRAY[ROW(a.book_rank_tip,a.revision+1,
      (excluded.book_rank_history[1]).previous_keywords,(excluded.book_rank_history[1]).previous_words,
      (excluded.book_rank_history[1]).planned_keywords,(excluded.book_rank_history[1]).planned_words
    )::search.book_rank_transition]||a.book_rank_history[1:3]
  RETURNING book_rank_tip
$_$;

DROP FUNCTION search.book_rank_pending_candidates(text, bigint, search.book_rank_keyword_multirange, numrange, jsonb);
CREATE FUNCTION search.book_rank_pending_candidates(prefix text, generation bigint, keywords search.book_rank_keyword_multirange, words numrange) RETURNS TABLE(previous_filter jsonb, planned_filter jsonb)
    LANGUAGE sql STABLE ROWS 3
    SET enable_seqscan TO 'off'
    SET enable_bitmapscan TO 'off'
    AS $_$
SELECT c.book_rank_previous_filter,c.book_rank_filter
FROM search.discovery_copy c
WHERE (c.prefix,c.generation,c.kind)=($1,$2,'schema:Book')
  AND NOT c.settled
  AND NOT (search.book_rank_filter_excludes(c.book_rank_previous_filter) AND search.book_rank_filter_excludes(c.book_rank_filter))
  AND range_merge(search.book_rank_keyword_bounds(c.book_rank_previous_filter),search.book_rank_keyword_bounds(c.book_rank_filter)) && $3
  AND range_merge(search.book_rank_word_bounds(c.book_rank_previous_filter),search.book_rank_word_bounds(c.book_rank_filter)) && $4
LIMIT 3
$_$;

DROP INDEX search.discovery_book_rank_unproved_intent;
CREATE INDEX discovery_book_rank_unproved_intent ON search.discovery_copy USING gist (prefix, generation, range_merge(search.book_rank_keyword_bounds(book_rank_previous_filter), search.book_rank_keyword_bounds(book_rank_filter)), range_merge(search.book_rank_word_bounds(book_rank_previous_filter), search.book_rank_word_bounds(book_rank_filter))) WHERE ((kind = 'schema:Book'::text) AND (NOT settled) AND (NOT (search.book_rank_filter_excludes(book_rank_previous_filter) AND search.book_rank_filter_excludes(book_rank_filter))));

DROP FUNCTION search.book_rank_term_capacity(jsonb, jsonb, integer);

DROP FUNCTION search.book_rank_term_bound(jsonb, integer);

ALTER TABLE search.public_filter_pit_claim DROP COLUMN book_rank_term_demand;
ALTER TABLE search.public_filter_repair_authority DROP COLUMN book_rank_term_history;
