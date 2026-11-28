-- migrate:up
CREATE FUNCTION semantic.discovery_read_domain(value text) RETURNS jsonb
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

-- Retained pages and live reads share the same published population. Re-open the exact
-- parent's original settlement with the native implementation, including its enrolled keys.
ALTER FUNCTION semantic.public_filter_mixed_coverage(text,text,uuid,uuid,text)
  RENAME TO public_filter_exact_scope_coverage;
CREATE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text)
RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
LANGUAGE plpgsql STABLE ROWS 1 AS $$
#variable_conflict use_column
BEGIN
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,r.consumer
    FROM child c JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
      AND ($4 IS NULL OR b.bootstrap=$4) AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT semantic.discovery_read_domain(d.capture) AS domain OFFSET 0) shape
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND r.consumer=CASE WHEN d.read_definition=$3 THEN $5
        ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
    ORDER BY (d.read_definition=$3) DESC,b.bootstrap
  )
  SELECT proof.* FROM parents p CROSS JOIN LATERAL
    semantic.public_filter_exact_scope_coverage($1,$2,p.read_definition,p.bootstrap,p.consumer) proof
  WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
    AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  LIMIT 1;
  IF FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
END
$$;

-- migrate:down
DROP FUNCTION semantic.public_filter_mixed_coverage(text,text,uuid,uuid,text);
ALTER FUNCTION semantic.public_filter_exact_scope_coverage(text,text,uuid,uuid,text)
  RENAME TO public_filter_mixed_coverage;
DROP FUNCTION semantic.discovery_read_domain(text);
