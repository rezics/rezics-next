-- migrate:up
-- Only the mixed registration can borrow population coverage for a fresh Feed
-- window. The exact child definition still supplies its predicate, direction
-- and search_after to the engine, both disclosure checks and cursor custody.
CREATE FUNCTION semantic.public_filter_feed_domain(value text, coverage text[], dependencies jsonb, publisher boolean) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
DECLARE
  capture jsonb := value::jsonb;
  fields jsonb;
  base text;
  scope text;
  predicate jsonb;
  original jsonb;
  expected jsonb;
  subject CONSTANT jsonb := '{"term":{"owner":"semantic"}}';
  placed CONSTANT jsonb := '{"prefix":{"statements":"rezics:aboutPost=/posts/"}}';
  keyset jsonb;
  by_id boolean;
BEGIN
  IF capture->>0 IS DISTINCT FROM 'object' OR jsonb_typeof(capture->1) IS DISTINCT FROM 'array' THEN
    RETURN NULL;
  END IF;
  SELECT jsonb_object_agg(m->>0,m->1) INTO fields
  FROM jsonb_array_elements(capture->1) AS member(m)
  HAVING count(*)=count(DISTINCT m->>0);
  IF fields IS NULL OR fields ?| ARRAY['populationCoverage','textField','creditQualifiers'] THEN
    RETURN NULL;
  END IF;
  -- About placement has its own population. Require the same compiler scope,
  -- selected property, posting predicate and dependency on both sides. Content
  -- still resolves each placement against live language, revision and access.
  IF fields ? 'feedIntroductions' THEN
    scope := fields#>>'{feedIntroductions,1}';
    IF scope IS NULL OR scope NOT IN ('subjects','mixed')
       OR fields->'feedIntroductions' IS DISTINCT FROM jsonb_build_array('value',scope)
       OR NOT (ARRAY['["property","rezics:aboutPost"]'] <@ coverage)
       OR NOT EXISTS (SELECT FROM jsonb_array_elements(dependencies) k
                      WHERE k='{"kind":"property","property":"rezics:aboutPost"}'::jsonb) THEN
      RETURN NULL;
    END IF;
    predicate := semantic.public_filter_native_json(fields->'filter');
    original := predicate#>'{bool,filter,0}';
    expected := CASE WHEN scope='subjects' THEN
      jsonb_build_object('bool',jsonb_build_object('filter',jsonb_build_array(subject,placed)))
    ELSE
      jsonb_build_object('bool',jsonb_build_object('minimum_should_match',1,'should',jsonb_build_array(
        jsonb_build_object('bool',jsonb_build_object('must_not',jsonb_build_array(subject))),placed)))
    END;
    IF predicate IS DISTINCT FROM jsonb_build_object('bool',jsonb_build_object(
        'filter',jsonb_build_array(original,expected))) THEN RETURN NULL; END IF;
  END IF;

  by_id := fields->'sort'='["value","id"]'::jsonb;
  IF by_id THEN
    IF fields->'descendingId' IS DISTINCT FROM '["value",true]'::jsonb THEN RETURN NULL; END IF;
  ELSIF fields->'sort'='["value","name"]'::jsonb THEN
    IF scope IS NULL OR fields ?| ARRAY['after','descendingId'] THEN RETURN NULL; END IF;
  ELSIF fields->'sort' IS DISTINCT FROM '["value","relevance"]'::jsonb OR fields ? 'descendingId'
     OR (scope IS NULL AND NOT (fields ? 'after')) OR fields#>>'{text,0}' IS DISTINCT FROM 'object'
     OR fields#>>'{query,0}' IS DISTINCT FROM 'object' THEN
    RETURN NULL;
  END IF;

  IF fields ? 'after' THEN
    -- An interior window can consume a complete population, never publish one.
    keyset := fields#>'{after,1}';
    IF publisher OR jsonb_typeof(keyset) IS DISTINCT FROM 'array'
       OR fields->'after' IS DISTINCT FROM jsonb_build_array('array',keyset) THEN
      RETURN NULL;
    END IF;
    -- Match Search's discoveryTuple for ID and relevance. Empty tie-breaker
    -- components are allowed but their tagged values must be strings.
    IF jsonb_array_length(keyset)<>(CASE WHEN by_id THEN 3 ELSE 4 END)
       OR EXISTS (SELECT FROM jsonb_array_elements(keyset) AS k
                  WHERE k IS DISTINCT FROM jsonb_build_array('value',k->1))
       OR jsonb_typeof(keyset#>'{-3,1}') IS DISTINCT FROM 'string'
       OR keyset#>>'{-3,1}' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
       OR jsonb_typeof(keyset#>'{-2,1}') IS DISTINCT FROM 'string'
       OR jsonb_typeof(keyset#>'{-1,1}') IS DISTINCT FROM 'string' THEN
      RETURN NULL;
    END IF;
    IF NOT by_id THEN
      IF jsonb_typeof(keyset#>'{0,1}') IS DISTINCT FROM 'number' THEN RETURN NULL; END IF;
      IF abs((keyset#>>'{0,1}')::numeric)>1.7976931348623157e308 THEN RETURN NULL; END IF;
    END IF;
  END IF;
  SELECT jsonb_build_array('object',jsonb_agg(
    CASE WHEN scope IS NOT NULL AND m->>0='filter'
      THEN jsonb_build_array('filter',jsonb_build_array('value',original)) ELSE m END ORDER BY i))::text
  INTO base
  FROM jsonb_array_elements(capture->1) WITH ORDINALITY AS member(m,i)
  WHERE m->>0 NOT IN ('after','descendingId','feedIntroductions');
  RETURN semantic.discovery_read_domain(base) ||
    CASE WHEN scope IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('feedIntroductions',scope) END;
END
$_$;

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
    SELECT d.*,coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture)) AS domain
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
    CROSS JOIN LATERAL (SELECT coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture)) AS domain OFFSET 0) shape
    CROSS JOIN LATERAL (SELECT CASE WHEN d.read_definition=$3 THEN $5
      ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END AS consumer OFFSET 0) expected
    WHERE shape.domain->'kinds'=c.domain->'kinds'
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

DROP FUNCTION semantic.public_filter_feed_domain(text, text[], jsonb, boolean);
