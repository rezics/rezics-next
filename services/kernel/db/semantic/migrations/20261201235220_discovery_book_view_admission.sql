-- migrate:up
CREATE FUNCTION semantic.discovery_book_view_capture(value text) RETURNS boolean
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

CREATE OR REPLACE FUNCTION semantic.public_filter_exact_scope_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_mixed_page_scope(d.capture) AS scope
  FROM semantic.public_filter_read_definition d
  WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
), candidates AS MATERIALIZED (
  SELECT child.read_definition,$5 AS consumer FROM child WHERE $4 IS NULL
  UNION ALL
  SELECT compatible.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,compatible.read_definition)
  FROM child CROSS JOIN LATERAL (
    SELECT d.read_definition FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=
        (child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND d.read_definition<>child.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
      AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope
      AND EXISTS (
        SELECT 1 FROM search.public_filter_registration r
        JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(r.partition_no,r.id,0)
        JOIN semantic.public_filter_repair_step seal
          ON (seal.partition_no,seal.bootstrap,seal.execution)=(h.partition_no,h.baseline_bootstrap,h.acknowledged_execution)
        WHERE r.partition_no=d.partition_no AND r.physical_target=$1 AND r.state='active'
          AND md5(r.consumer)=md5(semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition))
          AND r.consumer=semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition)
          AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
          AND seal.complete AND seal.ack_after=4096
      )
    ORDER BY d.read_definition LIMIT 4
  ) compatible WHERE $4 IS NULL
  UNION ALL
  SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
  FROM child JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
  WHERE (d.source_id,d.configuration,d.release_digest)=(child.source_id,child.configuration,child.release_digest)
    AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
    AND (d.read_definition=$3 OR semantic.public_filter_mixed_page_scope(d.capture)=child.scope)
)
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates candidate
JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  AND t.incarnation=$2
JOIN search.discovery_generation g ON g.partition_no=0 AND g.state IN ('active','ready','retiring')
  AND g.prefix=regexp_replace(r.physical_target,'discovery-g[1-9][0-9]*$','')
  AND g.prefix||'discovery-g'||g.generation::text=r.physical_target AND g.index_uuid=t.incarnation
  AND g.capability->>'physicalTarget'=r.physical_target AND g.capability->>'uuid'=t.incarnation
  AND g.capability->>'incarnation'=g.incarnation::text
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.account_after=4096 AND b.coverage_after=4096 AND b.coverage_sealed
  AND b.queried=h.acknowledged_observation AND ($4 IS NULL OR b.bootstrap=$4)
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
  AND o.state='open'
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=r.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
  AND d.read_definition=candidate.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN search.public_filter_coverage_baseline last_home ON
  (last_home.partition_no,last_home.registration,last_home.bootstrap,last_home.source_home)=(0,r.id,b.bootstrap,4095)
  AND last_home.root=c.root
WHERE r.physical_target ~ 'discovery-g[1-9][0-9]*$'
  AND (g.state='active' OR EXISTS (
    SELECT FROM search.discovery_book_view book
    JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation
      WHERE route=0 ORDER BY head DESC LIMIT 1) release
      ON (release.head,release.digest)=(book.release_head,book.release_digest)
    WHERE (book.partition_no,book.prefix,book.generation,book.index_uuid,book.incarnation)=
        (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
      AND (book.registration,book.definition,book.bootstrap,book.release_digest)=
        (r.id,d.read_definition,b.bootstrap,d.release_digest)
      -- Only the original named Book parent can use this branch.
      AND ($3,$4)=(d.read_definition,b.bootstrap) AND b.snapshot_kind='pit'
      AND semantic.discovery_book_view_capture(d.capture)
  ))
ORDER BY (d.read_definition=$3) DESC,b.bootstrap LIMIT 1
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
#variable_conflict use_column
BEGIN
  -- A copy outside global serving can satisfy only this compound Book capture.
  -- The child may vary title, keyword and range operands. Reopen the exact
  -- installed parent rather than scanning other preparations on this copy.
  IF EXISTS (
    SELECT FROM search.discovery_generation g
    WHERE (g.partition_no,g.prefix,g.generation)=(0,
      regexp_replace($1,'discovery-g[1-9][0-9]*$',''),substring($1 FROM 'discovery-g([1-9][0-9]{0,17})$')::bigint)
      AND g.index_uuid=$2
      AND g.state IN ('ready','retiring')
  ) THEN
    RETURN QUERY WITH child AS MATERIALIZED (
      SELECT d.*,semantic.discovery_read_domain(d.capture) AS domain
      FROM semantic.public_filter_read_definition d
      WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
        AND semantic.discovery_book_view_capture(d.capture)
    ), parent AS MATERIALIZED (
      SELECT v.bootstrap,v.definition,r.id,r.consumer
      FROM child c
      JOIN search.discovery_book_view v ON v.partition_no=0
        AND v.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
        AND v.prefix||'discovery-g'||v.generation::text=$1 AND v.index_uuid=$2
        AND v.release_digest=c.release_digest AND ($4 IS NULL OR v.bootstrap=$4)
      JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
        AND r.physical_target=$1 AND r.consumer=CASE WHEN v.definition=$3 THEN $5
          ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,v.definition) END
      JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,v.definition)
        AND (d.source_id,d.configuration,d.release_digest)=(c.source_id,c.configuration,c.release_digest)
      WHERE semantic.discovery_read_domain(d.capture)=c.domain AND d.coverage_keys @> c.coverage_keys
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
    RETURN;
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
$_$;

-- migrate:down
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE plpgsql STABLE ROWS 1
    AS $_$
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
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_exact_scope_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_mixed_page_scope(d.capture) AS scope
  FROM semantic.public_filter_read_definition d
  WHERE (d.partition_no,d.read_definition)=(0,$3) AND '["domain","accounts"]'=ANY(d.coverage_keys)
), candidates AS MATERIALIZED (
  SELECT child.read_definition,$5 AS consumer FROM child WHERE $4 IS NULL
  UNION ALL
  SELECT compatible.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,compatible.read_definition)
  FROM child CROSS JOIN LATERAL (
    SELECT d.read_definition FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=
        (child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND d.read_definition<>child.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
      AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND md5(semantic.public_filter_mixed_page_scope(d.capture)::text)=md5(child.scope::text)
      AND semantic.public_filter_mixed_page_scope(d.capture)=child.scope
      AND EXISTS (
        SELECT 1 FROM search.public_filter_registration r
        JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(r.partition_no,r.id,0)
        JOIN semantic.public_filter_repair_step seal
          ON (seal.partition_no,seal.bootstrap,seal.execution)=(h.partition_no,h.baseline_bootstrap,h.acknowledged_execution)
        WHERE r.partition_no=d.partition_no AND r.physical_target=$1 AND r.state='active'
          AND md5(r.consumer)=md5(semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition))
          AND r.consumer=semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition)
          AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
          AND seal.complete AND seal.ack_after=4096
      )
    ORDER BY d.read_definition LIMIT 4
  ) compatible WHERE $4 IS NULL
  UNION ALL
  SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
  FROM child JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
  WHERE (d.source_id,d.configuration,d.release_digest)=(child.source_id,child.configuration,child.release_digest)
    AND d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
    AND (d.read_definition=$3 OR semantic.public_filter_mixed_page_scope(d.capture)=child.scope)
)
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,b.coverage_generation,
       b.coverage_root,d.coverage_keys
FROM candidates candidate
JOIN search.public_filter_registration r ON r.partition_no=0 AND r.physical_target=$1 AND r.state='active'
  AND md5(r.consumer)=md5(candidate.consumer) AND r.consumer=candidate.consumer
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(r.partition_no,r.physical_target)
  AND t.incarnation=$2
JOIN search.discovery_generation g ON g.partition_no=0 AND g.state='active'
  AND g.prefix=regexp_replace(r.physical_target,'discovery-g[1-9][0-9]*$','')
  AND g.prefix||'discovery-g'||g.generation::text=r.physical_target AND g.index_uuid=t.incarnation
  AND g.capability->>'physicalTarget'=r.physical_target AND g.capability->>'uuid'=t.incarnation
  AND g.capability->>'incarnation'=g.incarnation::text
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.acknowledged_baseline=h.baseline_bootstrap AND NOT h.behind
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,h.baseline_bootstrap)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.account_after=4096 AND b.coverage_after=4096 AND b.coverage_sealed
  AND b.queried=h.acknowledged_observation AND ($4 IS NULL OR b.bootstrap=$4)
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
  AND o.state='open'
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=r.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.complete AND seal.ack_after=4096
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
  AND d.read_definition=candidate.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND s.owner_epoch=p.epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND c.generation=b.coverage_generation
  AND c.root=b.coverage_root AND c.definition=d.read_definition AND c.consumer=r.consumer
JOIN search.public_filter_coverage_baseline last_home ON
  (last_home.partition_no,last_home.registration,last_home.bootstrap,last_home.source_home)=(0,r.id,b.bootstrap,4095)
  AND last_home.root=c.root
WHERE r.physical_target ~ 'discovery-g[1-9][0-9]*$'
ORDER BY (d.read_definition=$3) DESC,b.bootstrap LIMIT 1
$_$;

DROP FUNCTION semantic.discovery_book_view_capture(text);
