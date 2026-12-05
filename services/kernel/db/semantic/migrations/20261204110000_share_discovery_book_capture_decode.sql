-- migrate:up

-- Retain the decoded plan alongside its checked Discovery domain.
CREATE FUNCTION semantic.discovery_read_shape(value text) RETURNS TABLE(native jsonb, domain jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $$
WITH RECURSIVE shape AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(value::jsonb) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(value::jsonb->1) m) AS members
  WHERE semantic.public_filter_mixed_page_scope(value) IS NOT NULL
), capture AS (
  SELECT *,native->'filter' AS predicate,native->'filterDocument' AS document,
    members->'filterDocument'='["undefined"]'::jsonb AS unfiltered
  FROM shape WHERE native->>'representation'='discovery-v1' AND native->>'comparator'='mixed-public-v1'
    AND native->>'sort' IN ('id','name','relevance') AND native->>'after' IS NULL
    AND (native - ARRAY['size','pageSize','sort','filter','filterDocument','text','query','boost','textField','creditQualifiers',
      'representation','comparator','overflowProperties','populationCoverage'])='{}'::jsonb
    AND (NOT members ? 'populationCoverage' OR members->'populationCoverage'='["value","intrinsic-v1"]'::jsonb)
    AND jsonb_typeof(native->'overflowProperties')='array'
    AND (members->'text'='["undefined"]'::jsonb OR (jsonb_typeof(native->'text')='object' AND jsonb_typeof(native->'query')='object'))
    AND (native->>'textField' IS NULL OR native->>'textField'='credited_creator')
), nodes(node) AS (
  SELECT document FROM capture WHERE NOT unfiltered
  UNION ALL
  SELECT item FROM nodes CROSS JOIN LATERAL jsonb_array_elements(CASE
    WHEN jsonb_typeof(node->'and')='array' THEN node->'and'
    WHEN jsonb_typeof(node->'or')='array' THEN node->'or'
    WHEN node ? 'not' THEN jsonb_build_array(node->'not') ELSE '[]'::jsonb END) item
), checked AS (
  SELECT *,CASE WHEN unfiltered THEN predicate ELSE predicate#>'{bool,filter,0}' END AS base FROM capture
  WHERE unfiltered OR (jsonb_typeof(document)='object' AND jsonb_typeof(predicate#>'{bool,filter,1}')='object'
    AND predicate=jsonb_build_object('bool',jsonb_build_object('filter',
      jsonb_build_array(predicate#>'{bool,filter,0}',predicate#>'{bool,filter,1}'))))
)
SELECT native,jsonb_build_object('kinds',base#>'{terms,kind}','complete',
  (members ? 'textField' AND members->'textField'<>'["undefined"]'::jsonb)
  OR (members ? 'creditQualifiers' AND members->'creditQualifiers'<>'["undefined"]'::jsonb)
  OR EXISTS (SELECT FROM nodes WHERE node ? 'statement'))
FROM checked WHERE jsonb_typeof(base#>'{terms,kind}')='array'
  AND base=jsonb_build_object('terms',jsonb_build_object('kind',base#>'{terms,kind}'))
  AND jsonb_array_length(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END)>0
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END) k WHERE jsonb_typeof(k)<>'string')
  AND NOT EXISTS (SELECT FROM nodes WHERE jsonb_typeof(node)<>'object'
    OR (node - ARRAY['and','or','not','kind','type','statement'])<>'{}'::jsonb
    OR (SELECT count(*) FROM jsonb_object_keys(CASE WHEN jsonb_typeof(node)='object' THEN node END))<>1)
$$;

CREATE OR REPLACE FUNCTION semantic.discovery_read_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT shape.domain FROM semantic.discovery_read_shape(value) shape
$$;

CREATE FUNCTION semantic.discovery_book_view_domain(value text) RETURNS jsonb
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

CREATE OR REPLACE FUNCTION semantic.discovery_book_view_capture(value text) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
SELECT semantic.discovery_book_view_domain(value) IS NOT NULL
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

CREATE OR REPLACE FUNCTION semantic.discovery_read_domain(value text) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $$
WITH RECURSIVE shape AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(value::jsonb) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(value::jsonb->1) m) AS members
  WHERE semantic.public_filter_mixed_page_scope(value) IS NOT NULL
), capture AS (
  SELECT *,native->'filter' AS predicate,native->'filterDocument' AS document,
    members->'filterDocument'='["undefined"]'::jsonb AS unfiltered
  FROM shape WHERE native->>'representation'='discovery-v1' AND native->>'comparator'='mixed-public-v1'
    AND native->>'sort' IN ('id','name','relevance') AND native->>'after' IS NULL
    AND (native - ARRAY['size','pageSize','sort','filter','filterDocument','text','query','boost','textField','creditQualifiers',
      'representation','comparator','overflowProperties','populationCoverage'])='{}'::jsonb
    AND (NOT members ? 'populationCoverage' OR members->'populationCoverage'='["value","intrinsic-v1"]'::jsonb)
    AND jsonb_typeof(native->'overflowProperties')='array'
    AND (members->'text'='["undefined"]'::jsonb OR (jsonb_typeof(native->'text')='object' AND jsonb_typeof(native->'query')='object'))
    AND (native->>'textField' IS NULL OR native->>'textField'='credited_creator')
), nodes(node) AS (
  SELECT document FROM capture WHERE NOT unfiltered
  UNION ALL
  SELECT item FROM nodes CROSS JOIN LATERAL jsonb_array_elements(CASE
    WHEN jsonb_typeof(node->'and')='array' THEN node->'and'
    WHEN jsonb_typeof(node->'or')='array' THEN node->'or'
    WHEN node ? 'not' THEN jsonb_build_array(node->'not') ELSE '[]'::jsonb END) item
), checked AS (
  SELECT *,CASE WHEN unfiltered THEN predicate ELSE predicate#>'{bool,filter,0}' END AS base FROM capture
  WHERE unfiltered OR (jsonb_typeof(document)='object' AND jsonb_typeof(predicate#>'{bool,filter,1}')='object'
    AND predicate=jsonb_build_object('bool',jsonb_build_object('filter',
      jsonb_build_array(predicate#>'{bool,filter,0}',predicate#>'{bool,filter,1}'))))
)
SELECT jsonb_build_object('kinds',base#>'{terms,kind}','complete',
  (members ? 'textField' AND members->'textField'<>'["undefined"]'::jsonb)
  OR (members ? 'creditQualifiers' AND members->'creditQualifiers'<>'["undefined"]'::jsonb)
  OR EXISTS (SELECT FROM nodes WHERE node ? 'statement'))
FROM checked WHERE jsonb_typeof(base#>'{terms,kind}')='array'
  AND base=jsonb_build_object('terms',jsonb_build_object('kind',base#>'{terms,kind}'))
  AND jsonb_array_length(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END)>0
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(CASE WHEN jsonb_typeof(base#>'{terms,kind}')='array' THEN base#>'{terms,kind}' END) k WHERE jsonb_typeof(k)<>'string')
  AND NOT EXISTS (SELECT FROM nodes WHERE jsonb_typeof(node)<>'object'
    OR (node - ARRAY['and','or','not','kind','type','statement'])<>'{}'::jsonb
    OR (SELECT count(*) FROM jsonb_object_keys(CASE WHEN jsonb_typeof(node)='object' THEN node END))<>1)
$$;

DROP FUNCTION semantic.discovery_book_view_domain(text);
DROP FUNCTION semantic.discovery_read_shape(text);
