-- migrate:up
-- The fixed enrollment has a new dependency set. Its identity changes before any new receiver can serve.
CREATE OR REPLACE FUNCTION semantic.discovery_read_shape(value text) RETURNS TABLE(native jsonb, domain jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $_$
WITH RECURSIVE encoded AS (
  SELECT value::jsonb AS input
), admitted AS (
  SELECT input FROM encoded
  -- Both scope variants include representation. For a native object, test
  -- scope eligibility before decoding without constructing either scope.
  WHERE CASE WHEN input->>0='object' THEN (
    SELECT mixed AND page_size BETWEEN 1 AND 100 AND width=least(200,2*page_size+1)
    FROM (
      SELECT bool_or(name='representation' AND scalar='discovery-v1') AS mixed,
        max(number) FILTER (WHERE name='size') AS width,
        max(number) FILTER (WHERE name='pageSize') AS page_size
      FROM jsonb_array_elements(input->1) member
      CROSS JOIN LATERAL (SELECT member->>0 AS name,member #>> '{1,1}' AS scalar) field
      CROSS JOIN LATERAL (SELECT CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$'
        AND jsonb_typeof(member #> '{1,1}')='number' THEN scalar::int END AS number) numeric_field
    ) bounds
  ) ELSE semantic.public_filter_mixed_page_scope(value) IS NOT NULL END
), shape AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(input) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(input->1) m) AS members
  FROM admitted
), capture AS (
  SELECT *,native->'filter' AS predicate,native->'filterDocument' AS document,
    members->'filterDocument'='["undefined"]'::jsonb AS unfiltered
  FROM shape WHERE native->>'representation'='discovery-v1' AND native->>'comparator'='mixed-public-v1'
    AND native->>'sort' IN ('id','name','relevance') AND native->>'after' IS NULL
    AND (native - ARRAY['size','pageSize','sort','filter','filterDocument','text','query','boost','textField','creditQualifiers',
      'representation','comparator','overflowProperties','populationCoverage'])='{}'::jsonb
    AND (NOT members ? 'populationCoverage' OR members->'populationCoverage'='["value","intrinsic-v2"]'::jsonb)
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
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text, prefer_book_view boolean) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
DECLARE
  physical_state text;
  physical_incarnation uuid;
  named_only boolean;
  shelf_domain jsonb;
BEGIN
  SELECT g.state,g.incarnation INTO physical_state,physical_incarnation
    FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2 AND g.state IN ('active','ready','retiring');
  named_only := physical_state IN ('ready','retiring');
  -- A plain Book shelf has its own predicate, PIT and cursor. Only the active
  -- allocation can lend the background population to an ordinary name read.
  IF physical_state='active' AND $4 IS NULL AND NOT $6 THEN
    SELECT shape.domain INTO shelf_domain
    FROM semantic.public_filter_read_definition d
    CROSS JOIN LATERAL semantic.discovery_read_shape(d.capture) shape
    CROSS JOIN LATERAL (SELECT shape.native#>'{filterDocument,and}' AS leaves) f
    CROSS JOIN LATERAL (SELECT CASE
      WHEN leaves->0='{"type":{"in":["schema:Book"]}}'::jsonb THEN leaves->1
      WHEN leaves->1='{"type":{"in":["schema:Book"]}}'::jsonb THEN leaves->0
    END AS term) choice
    WHERE (d.partition_no,d.read_definition)=(0,$3)
      AND '["order","name"]'=ANY(d.coverage_keys)
      AND shape.native->>'sort'='name' AND shape.native->>'text' IS NULL
      AND shape.native->>'textField' IS NULL AND shape.native->>'creditQualifiers' IS NULL
      AND shape.native->'overflowProperties' IN ('["schema:keywords"]'::jsonb,'["schema:genre"]'::jsonb)
      AND leaves->2 IS NULL AND jsonb_typeof(term#>'{statement,in,0}')='string'
      AND term=jsonb_build_object('statement',jsonb_build_object(
        'property',shape.native#>>'{overflowProperties,0}','in',term#>'{statement,in}'));
  END IF;
  -- Ready and retiring copies require their published Book view. A serving
  -- Book attachment on an active copy can use the same keyed proof when the
  -- view still identifies the current release and physical allocation.
  IF named_only OR ($6 AND physical_state='active') OR shelf_domain IS NOT NULL THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,coalesce(shelf_domain,d.discovery_book_domain) AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
        AND (named_only OR (v.incarnation=physical_incarnation AND (v.release_head,v.release_digest)=(
          SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)))
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE c.domain IS NOT NULL AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=c.domain AND d.coverage_keys @> c.coverage_keys
        AND d.dependency_keys @> c.dependency_keys
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
          SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
    )
    SELECT proof.* FROM parent p CROSS JOIN LATERAL
      semantic.public_filter_exact_scope_coverage($1,$2,p.definition,p.bootstrap,p.consumer) proof
    WHERE (proof.registration,proof.definition,proof.bootstrap)=(p.id,p.definition,p.bootstrap)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
    LIMIT 1;
    IF FOUND OR named_only THEN RETURN; END IF;
    -- Never enumerate unrelated shelf registrations on a cold or stale pointer.
    -- The exact query can still resume or prepare its own receiver.
    IF shelf_domain IS NOT NULL THEN
      RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,NULL,$5) c;
      RETURN;
    END IF;
  END IF;
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture),
        semantic.public_filter_feed_domain(d.capture,d.coverage_keys,d.dependency_keys,false)) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), candidate_parent(bootstrap,consumer) AS MATERIALIZED (
    -- A retained observation names its original parent. Resolve that one
    -- bootstrap first. The exact scope proof below qualifies its consumer and
    -- receiver against the current target.
    SELECT $4,NULL::text WHERE $4 IS NOT NULL
    UNION ALL
    SELECT h.baseline_bootstrap,r.consumer
    FROM search.public_filter_registration r
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    WHERE $4 IS NULL AND EXISTS (SELECT FROM child)
      AND r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,expected.consumer
    FROM child c CROSS JOIN candidate_parent candidate
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,candidate.bootstrap)
      AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture),
        semantic.public_filter_feed_domain(d.capture,d.coverage_keys,d.dependency_keys,true)) AS domain OFFSET 0) shape
    CROSS JOIN LATERAL (SELECT CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer OFFSET 0) expected
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'feedIntroductions') IS NOT DISTINCT FROM (c.domain->'feedIntroductions')
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND (candidate.consumer IS NULL OR candidate.consumer=expected.consumer)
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
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text, prefer_book_view boolean) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
DECLARE
  physical_state text;
  physical_incarnation uuid;
  named_only boolean;
BEGIN
  SELECT g.state,g.incarnation INTO physical_state,physical_incarnation
    FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2 AND g.state IN ('active','ready','retiring');
  named_only := physical_state IN ('ready','retiring');
  -- Ready and retiring copies require their published Book view. A serving
  -- Book attachment on an active copy can use the same keyed proof when the
  -- view still identifies the current release and physical allocation.
  IF named_only OR ($6 AND physical_state='active') THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,d.discovery_book_domain AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
        AND (named_only OR (v.incarnation=physical_incarnation AND (v.release_head,v.release_digest)=(
          SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)))
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE c.domain IS NOT NULL AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=c.domain AND d.coverage_keys @> c.coverage_keys
        AND d.dependency_keys @> c.dependency_keys
        AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
          SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
    )
    SELECT proof.* FROM parent p CROSS JOIN LATERAL
      semantic.public_filter_exact_scope_coverage($1,$2,p.definition,p.bootstrap,p.consumer) proof
    WHERE (proof.registration,proof.definition,proof.bootstrap)=(p.id,p.definition,p.bootstrap)
      AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
      AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
      AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
    LIMIT 1;
    IF FOUND OR named_only THEN RETURN; END IF;
  END IF;
  -- A pinned same-definition call already names the original. This also terminates
  -- the recursive lookups made by older native coverage implementations.
  IF $4 IS NOT NULL AND EXISTS (
    SELECT FROM semantic.public_filter_bootstrap WHERE (partition_no,bootstrap,read_definition)=(0,$4,$3)
  ) THEN
    RETURN QUERY SELECT c.* FROM semantic.public_filter_exact_scope_coverage($1,$2,$3,$4,$5) c;
    RETURN;
  END IF;
  RETURN QUERY WITH child AS MATERIALIZED (
    SELECT d.*,coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture),
        semantic.public_filter_feed_domain(d.capture,d.coverage_keys,d.dependency_keys,false)) AS domain
    FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
  ), candidate_parent(bootstrap,consumer) AS MATERIALIZED (
    -- A retained observation names its original parent. Resolve that one
    -- bootstrap first. The exact scope proof below qualifies its consumer and
    -- receiver against the current target.
    SELECT $4,NULL::text WHERE $4 IS NOT NULL
    UNION ALL
    SELECT h.baseline_bootstrap,r.consumer
    FROM search.public_filter_registration r
    JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
      AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
    WHERE $4 IS NULL AND EXISTS (SELECT FROM child)
      AND r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  ), parents AS MATERIALIZED (
    SELECT b.bootstrap,d.read_definition,expected.consumer
    FROM child c CROSS JOIN candidate_parent candidate
    JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,candidate.bootstrap)
      AND b.state='adopted' AND b.coverage_sealed
      AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
      AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
    CROSS JOIN LATERAL (SELECT coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture),
        semantic.public_filter_feed_domain(d.capture,d.coverage_keys,d.dependency_keys,true)) AS domain OFFSET 0) shape
    CROSS JOIN LATERAL (SELECT CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer OFFSET 0) expected
    WHERE shape.domain->'kinds'=c.domain->'kinds'
      AND (shape.domain->'feedIntroductions') IS NOT DISTINCT FROM (c.domain->'feedIntroductions')
      AND (shape.domain->'complete'='true'::jsonb OR c.domain->'complete'='false'::jsonb)
      AND d.coverage_keys @> c.coverage_keys AND d.dependency_keys @> c.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(c.dependency_keys) k WHERE NOT EXISTS (
        SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
      AND (candidate.consumer IS NULL OR candidate.consumer=expected.consumer)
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
$_$;

CREATE OR REPLACE FUNCTION semantic.discovery_read_shape(value text) RETURNS TABLE(native jsonb, domain jsonb)
    LANGUAGE sql IMMUTABLE STRICT ROWS 1 PARALLEL SAFE
    AS $_$
WITH RECURSIVE encoded AS (
  SELECT value::jsonb AS input
), admitted AS (
  SELECT input FROM encoded
  -- Both scope variants include representation. For a native object, test
  -- scope eligibility before decoding without constructing either scope.
  WHERE CASE WHEN input->>0='object' THEN (
    SELECT mixed AND page_size BETWEEN 1 AND 100 AND width=least(200,2*page_size+1)
    FROM (
      SELECT bool_or(name='representation' AND scalar='discovery-v1') AS mixed,
        max(number) FILTER (WHERE name='size') AS width,
        max(number) FILTER (WHERE name='pageSize') AS page_size
      FROM jsonb_array_elements(input->1) member
      CROSS JOIN LATERAL (SELECT member->>0 AS name,member #>> '{1,1}' AS scalar) field
      CROSS JOIN LATERAL (SELECT CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$'
        AND jsonb_typeof(member #> '{1,1}')='number' THEN scalar::int END AS number) numeric_field
    ) bounds
  ) ELSE semantic.public_filter_mixed_page_scope(value) IS NOT NULL END
), shape AS MATERIALIZED (
  SELECT semantic.public_filter_native_json(input) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(input->1) m) AS members
  FROM admitted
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
$_$;
