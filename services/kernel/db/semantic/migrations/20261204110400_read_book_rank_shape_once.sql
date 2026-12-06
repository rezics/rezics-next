-- migrate:up

-- Qualify the exact Book capture and collect its rank operands in the same
-- traversal. Coverage callers only need the domain.
CREATE FUNCTION semantic.discovery_book_view_shape(value text, include_rank boolean) RETURNS TABLE(domain jsonb, rank_predicate jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $$
WITH capture AS MATERIALIZED (
  SELECT shape.native AS plan,shape.domain
  FROM semantic.discovery_read_shape(value) shape
  WHERE shape.domain->'complete'='true'::jsonb
), operands AS (
  SELECT plan,domain,plan#>'{filterDocument,and}' AS filter,plan->'text' AS title
  FROM capture
  WHERE plan->>'sort'='relevance' AND plan->>'textField' IS NULL AND plan->>'creditQualifiers' IS NULL
    AND plan->'overflowProperties' IN ('["schema:keywords","schema:wordCount"]'::jsonb,
      '["schema:wordCount","schema:keywords"]'::jsonb)
), titles AS (
  SELECT o.plan,o.filter,o.domain
  FROM operands o
  CROSS JOIN LATERAL (
    SELECT count(*) AS width,
      bool_and(jsonb_typeof(term->'value')='string' AND term->>'value'<>''
        AND term=jsonb_build_object('kind','term','value',term->'value')) AS valid,
      jsonb_agg(jsonb_build_object('match',jsonb_build_object('search_text',
        jsonb_build_object('_name','t'||(ordinal-1)::text,'operator','and','query',term->'value')))
        ORDER BY ordinal) AS matches
    FROM jsonb_array_elements(CASE
      WHEN o.title->>'kind'='term' THEN jsonb_build_array(o.title)
      WHEN o.title->>'kind'='and' AND jsonb_typeof(o.title->'children')='array'
        THEN o.title->'children'
      ELSE '[]'::jsonb END) WITH ORDINALITY terms(term,ordinal)
  ) t
  WHERE t.valid AND CASE
    WHEN t.width=1 THEN o.title->>'kind'='term' AND o.plan->'query'=t.matches->0
    WHEN t.width BETWEEN 2 AND 64 THEN o.title=jsonb_build_object('kind','and','children',o.title->'children')
      AND o.plan->'query'=jsonb_build_object('bool',jsonb_build_object('must',t.matches))
    ELSE false END
)
SELECT o.domain,
  CASE WHEN include_rank AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(leaves.tags) tag
    WHERE tag !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  ) THEN jsonb_build_object('keywords',leaves.tags,'wordCount',leaves.words) END
  FROM titles o
  CROSS JOIN LATERAL (
    -- An authored condition may group the same leaves in a positive conjunction.
    WITH RECURSIVE conjuncts(leaf) AS (
      SELECT child FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.filter)='array' THEN o.filter ELSE '[]'::jsonb END
      ) root(child)
      UNION ALL
      SELECT child FROM conjuncts
      CROSS JOIN LATERAL jsonb_array_elements(CASE
        WHEN jsonb_typeof(leaf->'and')='array' AND leaf=jsonb_build_object('and',leaf->'and')
        THEN leaf->'and' ELSE '[]'::jsonb END
      ) nested(child)
    )
    SELECT count(*) AS count,
      count(*) FILTER (WHERE leaf='{"type":{"in":["schema:Book"]}}'::jsonb) AS book,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:keywords','in',tag))
        AND jsonb_array_length(CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) BETWEEN 1 AND 64
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) value
          WHERE jsonb_typeof(value)<>'string' OR value='""'::jsonb)) AS keywords,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:wordCount','range',words))
        AND CASE WHEN jsonb_typeof(words)='object' THEN
          words->'unit'='"1"'::jsonb
          AND (words - ARRAY['unit','gte','lte'])='{}'::jsonb AND words ?| ARRAY['gte','lte']
          AND (NOT words ? 'gte' OR jsonb_typeof(words->'gte')='number')
          AND (NOT words ? 'lte' OR jsonb_typeof(words->'lte')='number')
          AND (NOT words ?& ARRAY['gte','lte'] OR words->'gte'<=words->'lte')
        END) AS word_count,
      (jsonb_agg(tag) FILTER (WHERE include_rank AND leaf#>>'{statement,property}'='schema:keywords'))->0 AS tags,
      (jsonb_agg(words) FILTER (WHERE include_rank AND leaf#>>'{statement,property}'='schema:wordCount'))->0 AS words
    FROM conjuncts
    CROSS JOIN LATERAL (VALUES (leaf#>'{statement,in}',leaf#>'{statement,range}')) statement(tag,words)
    WHERE NOT (leaf ? 'and' AND jsonb_typeof(leaf->'and')='array' AND leaf->'and'<>'[]'::jsonb
      AND leaf=jsonb_build_object('and',leaf->'and'))
  ) leaves
  WHERE o.plan->'filterDocument'=jsonb_build_object('and',o.filter)
    AND leaves.count=3 AND leaves.book=1 AND leaves.keywords=1 AND leaves.word_count=1
$$;

CREATE OR REPLACE FUNCTION semantic.discovery_book_view_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT shape.domain FROM semantic.discovery_book_view_shape(value, false) shape
$$;

CREATE OR REPLACE FUNCTION search.book_rank_registered_predicate(consumer text) RETURNS jsonb
    LANGUAGE sql STABLE STRICT
    AS $_$
WITH packed AS (
  SELECT CASE WHEN pg_input_is_valid(consumer,'jsonb') THEN consumer::jsonb END AS value
), definition AS (
  SELECT CASE WHEN value->>0='object' AND jsonb_typeof(value->1)='array'
    THEN search.public_filter_ack_field(value->1,'readDefinition')#>>'{}' END AS id
  FROM packed
), native AS MATERIALIZED (
  SELECT CASE WHEN pg_input_is_valid(d.capture,'jsonb') THEN d.capture::jsonb END AS capture
  FROM definition i JOIN semantic.public_filter_read_definition d
    ON (d.partition_no,d.read_definition)=(0,CASE WHEN pg_input_is_valid(i.id,'uuid') THEN i.id::uuid END)
)
SELECT shape.rank_predicate
FROM native CROSS JOIN LATERAL semantic.discovery_book_view_shape(
  CASE WHEN capture->>0='object' AND jsonb_typeof(capture->1)='array' THEN capture::text END, true
) shape
$_$;

CREATE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb, request_capture text) RETURNS boolean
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

CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
SELECT search.discovery_book_pit_open_excludes($1,$2,$3,$4,NULL::text)
$$;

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

CREATE OR REPLACE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text) RETURNS jsonb
    LANGUAGE sql STABLE
    AS $$
SELECT search.discovery_book_rank_registered_cut($1,$2,$3,NULL::text)
$$;

-- migrate:down

CREATE OR REPLACE FUNCTION search.discovery_book_rank_registered_cut(target text, index_uuid text, consumer text) RETURNS jsonb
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
  SELECT a.prefix,a.generation,search.book_rank_registered_predicate($3) AS predicate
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

DROP FUNCTION search.discovery_book_rank_registered_cut(text, text, text, text);

CREATE OR REPLACE FUNCTION search.discovery_book_pit_open_excludes(target text, consumer text, original jsonb, terminal jsonb) RETURNS boolean
    LANGUAGE sql STABLE
    AS $_$
WITH comparable AS MATERIALIZED (
  SELECT search.book_rank_registered_predicate($2) AS predicate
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

DROP FUNCTION search.discovery_book_pit_open_excludes(text, text, jsonb, jsonb, text);

CREATE OR REPLACE FUNCTION search.book_rank_registered_predicate(consumer text) RETURNS jsonb
    LANGUAGE sql STABLE STRICT
    AS $_$
WITH RECURSIVE packed AS (
  SELECT CASE WHEN pg_input_is_valid(consumer,'jsonb') THEN consumer::jsonb END AS value
), definition AS (
  SELECT CASE WHEN value->>0='object' AND jsonb_typeof(value->1)='array'
    THEN search.public_filter_ack_field(value->1,'readDefinition')#>>'{}' END AS id
  FROM packed
), native AS MATERIALIZED (
  SELECT CASE WHEN pg_input_is_valid(d.capture,'jsonb') THEN d.capture::jsonb END AS capture
  FROM definition i JOIN semantic.public_filter_read_definition d
    ON (d.partition_no,d.read_definition)=(0,CASE WHEN pg_input_is_valid(i.id,'uuid') THEN i.id::uuid END)
), root AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(capture)->'filterDocument' AS node
  FROM native WHERE CASE WHEN capture->>0='object' AND jsonb_typeof(capture->1)='array'
    THEN semantic.discovery_book_view_capture(capture::text) ELSE false END
), filters(node) AS (
  SELECT node FROM root
  UNION ALL
  SELECT child FROM filters
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(node->'and','[]'::jsonb)) child
)
SELECT jsonb_build_object('keywords',tags.node#>'{statement,in}','wordCount',words.node#>'{statement,range}')
FROM filters tags CROSS JOIN filters words
WHERE tags.node#>>'{statement,property}'='schema:keywords'
  AND words.node#>>'{statement,property}'='schema:wordCount'
  AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(tags.node#>'{statement,in}') value
    WHERE value !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
  )
$_$;

CREATE OR REPLACE FUNCTION semantic.discovery_book_view_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
WITH capture AS MATERIALIZED (
  SELECT shape.native AS plan,shape.domain
  FROM semantic.discovery_read_shape(value) shape
  WHERE shape.domain->'complete'='true'::jsonb
), operands AS (
  SELECT plan,domain,plan#>'{filterDocument,and}' AS filter,plan->'text' AS title
  FROM capture
  WHERE plan->>'sort'='relevance' AND plan->>'textField' IS NULL AND plan->>'creditQualifiers' IS NULL
    AND plan->'overflowProperties' IN ('["schema:keywords","schema:wordCount"]'::jsonb,
      '["schema:wordCount","schema:keywords"]'::jsonb)
), titles AS (
  SELECT o.plan,o.filter,o.domain
  FROM operands o
  CROSS JOIN LATERAL (
    SELECT count(*) AS width,
      bool_and(jsonb_typeof(term->'value')='string' AND term->>'value'<>''
        AND term=jsonb_build_object('kind','term','value',term->'value')) AS valid,
      jsonb_agg(jsonb_build_object('match',jsonb_build_object('search_text',
        jsonb_build_object('_name','t'||(ordinal-1)::text,'operator','and','query',term->'value')))
        ORDER BY ordinal) AS matches
    FROM jsonb_array_elements(CASE
      WHEN o.title->>'kind'='term' THEN jsonb_build_array(o.title)
      WHEN o.title->>'kind'='and' AND jsonb_typeof(o.title->'children')='array'
        THEN o.title->'children'
      ELSE '[]'::jsonb END) WITH ORDINALITY terms(term,ordinal)
  ) t
  WHERE t.valid AND CASE
    WHEN t.width=1 THEN o.title->>'kind'='term' AND o.plan->'query'=t.matches->0
    WHEN t.width BETWEEN 2 AND 64 THEN o.title=jsonb_build_object('kind','and','children',o.title->'children')
      AND o.plan->'query'=jsonb_build_object('bool',jsonb_build_object('must',t.matches))
    ELSE false END
)
SELECT o.domain
  FROM titles o
  CROSS JOIN LATERAL (
    -- An authored condition may group the same leaves in a positive conjunction.
    WITH RECURSIVE conjuncts(leaf) AS (
      SELECT child FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.filter)='array' THEN o.filter ELSE '[]'::jsonb END
      ) root(child)
      UNION ALL
      SELECT child FROM conjuncts
      CROSS JOIN LATERAL jsonb_array_elements(CASE
        WHEN jsonb_typeof(leaf->'and')='array' AND leaf=jsonb_build_object('and',leaf->'and')
        THEN leaf->'and' ELSE '[]'::jsonb END
      ) nested(child)
    )
    SELECT count(*) AS count,
      count(*) FILTER (WHERE leaf='{"type":{"in":["schema:Book"]}}'::jsonb) AS book,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:keywords','in',tag))
        AND jsonb_array_length(CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) BETWEEN 1 AND 64
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(tag)='array' THEN tag ELSE '[]'::jsonb END) value
          WHERE jsonb_typeof(value)<>'string' OR value='""'::jsonb)) AS keywords,
      count(*) FILTER (WHERE leaf=jsonb_build_object('statement',
          jsonb_build_object('property','schema:wordCount','range',words))
        AND CASE WHEN jsonb_typeof(words)='object' THEN
          words->'unit'='"1"'::jsonb
          AND (words - ARRAY['unit','gte','lte'])='{}'::jsonb AND words ?| ARRAY['gte','lte']
          AND (NOT words ? 'gte' OR jsonb_typeof(words->'gte')='number')
          AND (NOT words ? 'lte' OR jsonb_typeof(words->'lte')='number')
          AND (NOT words ?& ARRAY['gte','lte'] OR words->'gte'<=words->'lte')
        END) AS word_count
    FROM conjuncts
    CROSS JOIN LATERAL (VALUES (leaf#>'{statement,in}',leaf#>'{statement,range}')) statement(tag,words)
    WHERE NOT (leaf ? 'and' AND jsonb_typeof(leaf->'and')='array' AND leaf->'and'<>'[]'::jsonb
      AND leaf=jsonb_build_object('and',leaf->'and'))
  ) leaves
  WHERE o.plan->'filterDocument'=jsonb_build_object('and',o.filter)
    AND leaves.count=3 AND leaves.book=1 AND leaves.keywords=1 AND leaves.word_count=1
$$;

DROP FUNCTION semantic.discovery_book_view_shape(text, boolean);
