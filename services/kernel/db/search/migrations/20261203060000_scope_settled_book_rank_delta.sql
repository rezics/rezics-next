-- migrate:up
-- Resolve operands from the exact child definition retained by this registration.
CREATE FUNCTION search.book_rank_registered_predicate(consumer text) RETURNS jsonb
LANGUAGE sql STABLE STRICT AS $$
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
$$;

-- An indexed dimension excludes a Book only when all of its values are known
-- and outside the requested operands. Closed intervals intentionally retain overlap.
CREATE FUNCTION search.book_rank_filter_excludes(value jsonb, predicate jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
SELECT search.book_rank_filter_excludes(value) OR coalesce(
  CASE WHEN jsonb_typeof(value->'keywords')='array' AND jsonb_typeof(predicate->'keywords')='array' THEN
    jsonb_array_length(value->'keywords')<=128
    AND jsonb_array_length(predicate->'keywords') BETWEEN 1 AND 64
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(value->'keywords') tag
      WHERE jsonb_typeof(tag)<>'string' OR tag#>>'{}' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$')
    AND NOT (value->'keywords' ?| ARRAY(SELECT jsonb_array_elements_text(predicate->'keywords')))
  ELSE false END OR
  (jsonb_typeof(value->'wordCount')='array' AND predicate#>>'{wordCount,unit}'='1'
    AND jsonb_typeof(value#>'{wordCount,0}')='number' AND jsonb_typeof(value#>'{wordCount,1}')='number'
    AND value#>'{wordCount,2}' IS NULL AND value#>'{wordCount,0}'<=value#>'{wordCount,1}'
    AND ((jsonb_typeof(predicate#>'{wordCount,gte}')='number' AND value#>'{wordCount,1}'<predicate#>'{wordCount,gte}')
      OR (jsonb_typeof(predicate#>'{wordCount,lte}')='number' AND value#>'{wordCount,0}'>predicate#>'{wordCount,lte}'))),
  false)
$$;

-- migrate:down
DROP FUNCTION search.book_rank_filter_excludes(jsonb,jsonb);
DROP FUNCTION search.book_rank_registered_predicate(text);
