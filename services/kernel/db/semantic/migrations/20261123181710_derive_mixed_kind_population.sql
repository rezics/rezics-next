-- migrate:up
-- A mixed repair projects every original and dispatches by native identity. The unrestricted
-- producer can cover a narrower kind list and order within the same physical kind directory.
-- The child's serving capture, receipt checks, projection meaning and continuation stay exact.
CREATE FUNCTION semantic.public_filter_mixed_kind_domain(value text, unrestricted boolean) RETURNS jsonb
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    AS $_$
WITH shape AS (
  SELECT semantic.public_filter_native_json(value::jsonb) AS native,
    (SELECT jsonb_object_agg(m->>0,m->1) FROM jsonb_array_elements(value::jsonb->1) m) AS members
  WHERE semantic.public_filter_mixed_page_scope(value) IS NOT NULL
), capture AS (
  SELECT *,native->'filter' AS predicate,native->'filterDocument' AS document,
    members->'filterDocument'='["undefined"]'::jsonb AS unfiltered
  FROM shape WHERE native->>'representation'='discovery-v1' AND native->>'comparator'='mixed-public-v1'
    AND native->>'sort' IN ('id','name','relevance') AND members->'text'='["undefined"]'::jsonb
    AND (native - ARRAY['size','pageSize','sort','filter','filterDocument','text','representation','comparator','overflowProperties'])='{}'::jsonb
    AND native->'overflowProperties'='[]'::jsonb
), scope AS (
  SELECT *,CASE WHEN unfiltered THEN predicate ELSE predicate#>'{bool,filter,0}' END AS base FROM capture
  WHERE unfiltered OR (NOT unrestricted AND jsonb_typeof(document#>'{kind,in}')='array'
    AND document=jsonb_build_object('kind',jsonb_build_object('in',document#>'{kind,in}')))
)
SELECT base FROM scope WHERE jsonb_typeof(base#>'{terms,kind}')='array'
  AND base=jsonb_build_object('terms',jsonb_build_object('kind',base#>'{terms,kind}'))
  AND (unfiltered OR ((base#>'{terms,kind}') @> (document#>'{kind,in}')
    AND predicate=jsonb_build_object('bool',jsonb_build_object('filter',
      jsonb_build_array(base,jsonb_build_object('terms',jsonb_build_object('kind',document#>'{kind,in}')))))))
$_$;

CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET enable_seqscan TO 'off'
    AS $_$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_mixed_page_scope(d.capture) AS scope,
    semantic.public_filter_mixed_kind_domain(d.capture,false) AS kind_domain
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
  SELECT compatible.read_definition,semantic.public_filter_mixed_consumer_for_definition($5,$3,compatible.read_definition)
  FROM child CROSS JOIN LATERAL (
    SELECT d.read_definition FROM semantic.public_filter_read_definition d
    WHERE (d.partition_no,d.source_id,d.configuration,d.release_digest)=
        (child.partition_no,child.source_id,child.configuration,child.release_digest)
      AND d.read_definition<>child.read_definition AND '["domain","accounts"]'=ANY(d.coverage_keys)
      AND semantic.public_filter_mixed_kind_domain(d.capture,true) IS NOT NULL
      AND md5(semantic.public_filter_mixed_kind_domain(d.capture,true)::text)=md5(child.kind_domain::text)
      AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required))
      AND semantic.public_filter_mixed_kind_domain(d.capture,true)=child.kind_domain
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
  ) compatible WHERE $4 IS NULL AND child.kind_domain IS NOT NULL
  UNION ALL
  SELECT d.read_definition,CASE WHEN d.read_definition=$3 THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,$3,d.read_definition) END
  FROM child JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,$4)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(b.partition_no,b.read_definition)
  WHERE (d.source_id,d.configuration,d.release_digest)=(child.source_id,child.configuration,child.release_digest)
    AND ((d.coverage_keys=child.coverage_keys AND d.dependency_keys=child.dependency_keys
      AND (d.read_definition=$3 OR semantic.public_filter_mixed_page_scope(d.capture)=child.scope))
      OR (child.kind_domain IS NOT NULL AND d.coverage_keys @> child.coverage_keys AND d.dependency_keys @> child.dependency_keys
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(child.dependency_keys) required
        WHERE NOT EXISTS (SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required))
      AND semantic.public_filter_mixed_kind_domain(d.capture,true)=child.kind_domain))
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
CREATE OR REPLACE FUNCTION semantic.public_filter_mixed_coverage(physical_target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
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
DROP FUNCTION semantic.public_filter_mixed_kind_domain(text,boolean);
