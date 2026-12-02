-- migrate:up
CREATE OR REPLACE FUNCTION semantic.discovery_book_view_capture(value text) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
WITH capture AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(value::jsonb) AS plan
  WHERE semantic.discovery_read_domain(value)->'complete'='true'::jsonb
), operands AS (
  SELECT plan,plan#>'{filterDocument,and}' AS filter,plan->'text' AS title
  FROM capture
  WHERE plan->>'sort'='relevance' AND plan->>'textField' IS NULL AND plan->>'creditQualifiers' IS NULL
    AND plan->'overflowProperties' IN ('["schema:keywords","schema:wordCount"]'::jsonb,
      '["schema:wordCount","schema:keywords"]'::jsonb)
), titles AS (
  SELECT o.plan,o.filter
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
SELECT EXISTS (
  SELECT FROM titles o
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
)
$$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.discovery_book_view_capture(value text) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
WITH capture AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(value::jsonb) AS plan
  WHERE semantic.discovery_read_domain(value)->'complete'='true'::jsonb
), operands AS (
  SELECT plan,plan#>'{filterDocument,and}' AS filter,plan->'text' AS title
  FROM capture
  WHERE plan->>'sort'='relevance' AND plan->>'textField' IS NULL AND plan->>'creditQualifiers' IS NULL
    AND plan->'overflowProperties' IN ('["schema:keywords","schema:wordCount"]'::jsonb,
      '["schema:wordCount","schema:keywords"]'::jsonb)
), titles AS (
  SELECT o.plan,o.filter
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
SELECT EXISTS (
  SELECT FROM titles o
  CROSS JOIN LATERAL (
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
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(o.filter)='array' THEN o.filter ELSE '[]'::jsonb END) leaf
    CROSS JOIN LATERAL (VALUES (leaf#>'{statement,in}',leaf#>'{statement,range}')) statement(tag,words)
  ) leaves
  WHERE o.plan->'filterDocument'=jsonb_build_object('and',o.filter)
    AND leaves.count=3 AND leaves.book=1 AND leaves.keywords=1 AND leaves.word_count=1
)
$$;
