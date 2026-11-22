-- migrate:up
-- A mixed population repair enumerates and verifies every original in the
-- registered scope. Ordinary term values belong to the later serving capture.
DROP INDEX semantic.public_filter_mixed_page_scope;
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_page_scope(value text) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
WITH members AS (
  SELECT member,ordinal,member->>0 AS name,member #>> '{1,1}' AS scalar
  FROM jsonb_array_elements(value::jsonb->1) WITH ORDINALITY AS item(member,ordinal)
), shape AS (
  SELECT jsonb_agg(member ORDER BY ordinal) FILTER (WHERE name NOT IN ('size','pageSize')) AS scope,
    jsonb_agg(member ORDER BY ordinal) FILTER (WHERE name NOT IN ('size','pageSize','text','query','boost')) AS term_scope,
    max(CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$' AND jsonb_typeof(member #> '{1,1}')='number'
        THEN scalar::int END) FILTER (WHERE name='size') AS width,
    max(CASE WHEN scalar ~ '^[1-9][0-9]{0,2}$' AND jsonb_typeof(member #> '{1,1}')='number'
        THEN scalar::int END) FILTER (WHERE name='pageSize') AS page_size,
    bool_or(name='representation' AND scalar='discovery-v1') AS mixed,
    bool_or(name IN ('textField','creditQualifiers') AND member->1<>'["undefined"]'::jsonb) AS qualified,
    jsonb_object_agg(name,member->1) FILTER (WHERE name IN ('text','query','boost')) AS parts
  FROM members
), term AS (
  SELECT *,semantic.public_filter_native_json(parts->'text') AS input,
    semantic.public_filter_native_json(parts->'query') AS compiled
  FROM shape WHERE mixed AND page_size BETWEEN 1 AND 100 AND width=least(200,2*page_size+1)
)
SELECT CASE WHEN NOT qualified AND input->>'kind'='term' AND jsonb_typeof(input->'value')='string'
    AND compiled=jsonb_build_object('match',jsonb_build_object('search_text',
        jsonb_build_object('_name','t0','operator','and','query',input->'value')))
    AND (parts->'boost' IS NULL OR parts->'boost'='["undefined"]'::jsonb OR parts->'boost'->1=input->'value')
  THEN term_scope || '[["text",["population-term"]]]'::jsonb
  ELSE scope END FROM term
$$;

CREATE INDEX public_filter_mixed_page_scope ON semantic.public_filter_read_definition
  (partition_no,source_id,configuration,release_digest,md5(semantic.public_filter_mixed_page_scope(capture)::text),read_definition)
  WHERE '["domain","accounts"]'=ANY(coverage_keys);

-- Screen candidates for a terminal baseline before capping the lookup. Many
-- exact definitions can exist for a single population scope.
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE
    ROWS 1 SET plan_cache_mode=force_generic_plan SET join_collapse_limit=1 SET enable_seqscan=off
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

-- migrate:down
DO $$ BEGIN RAISE EXCEPTION 'Mixed term population coverage requires forward migration'; END $$;
