-- migrate:up

-- The named request knows the exact publication. Reopen its original settlement
-- without looking for compatible registrations or reconstructing a definition scope.
-- Callers still prove current receiver coverage, pending keys and population fences.
CREATE FUNCTION semantic.discovery_book_original_settlement(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid)
RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint,
  covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $$
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,
  b.coverage_generation,b.coverage_root,d.coverage_keys
FROM search.discovery_book_view v
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
  (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('active','ready','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')=($1,$2,g.incarnation::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
  ON (active.head,active.digest)=(v.release_head,v.release_digest)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=(0,$4,v.release_digest)
  AND '["domain","accounts"]'=ANY(d.coverage_keys)
JOIN search.public_filter_registration r ON (r.partition_no,r.id,r.physical_target)=(0,$3,$1) AND r.state='active'
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$1,$2)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,$5,d.read_definition)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
  AND (g.state='active' OR (b.snapshot_kind='pit' AND d.discovery_book_domain IS NOT NULL))
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.baseline_bootstrap=b.bootstrap AND h.acknowledged_baseline=b.bootstrap
  AND h.acknowledged_observation=b.queried AND NOT h.behind
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text AND o.state='open'
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=r.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN search.public_filter_coverage_baseline tail
  ON (tail.partition_no,tail.registration,tail.bootstrap,tail.source_home)=(0,r.id,b.bootstrap,4095) AND tail.root=c.root
WHERE $1 ~ 'discovery-g[1-9][0-9]*$'
  AND (v.partition_no,v.prefix,v.index_uuid,v.registration,v.definition,v.bootstrap)
    =(0,regexp_replace($1,'discovery-g[1-9][0-9]*$',''),$2,$3,$4,$5)
  AND v.prefix||'discovery-g'||v.generation::text=$1
LIMIT 1
$$;

CREATE OR REPLACE FUNCTION semantic.discovery_book_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT shape.domain,shape.rank_predicate AS predicate FROM semantic.discovery_book_view_shape($7,true) shape
  WHERE octet_length($7)<=1048576 AND jsonb_typeof($8)='array'
    AND '["domain","accounts"]'=ANY($9)
)
SELECT proof.*, request.predicate
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)
  =(0,v.definition,v.release_digest)
  AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=request.domain
  AND d.dependency_keys @> $8 AND d.coverage_keys @> $9
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration,s.route_digest)
  =(0,d.source_id,d.configuration,$5)
  AND s.family='global-subject-v1'
CROSS JOIN LATERAL semantic.discovery_book_original_settlement(
  $1||'discovery-g'||$2::text,$3,v.registration,v.definition,v.bootstrap
) proof
WHERE request.predicate IS NOT NULL
  AND NOT EXISTS (SELECT FROM jsonb_array_elements($8) required WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;

-- migrate:down

CREATE OR REPLACE FUNCTION semantic.discovery_book_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT shape.domain,shape.rank_predicate AS predicate FROM semantic.discovery_book_view_shape($7,true) shape
  WHERE octet_length($7)<=1048576 AND jsonb_typeof($8)='array'
    AND '["domain","accounts"]'=ANY($9)
)
SELECT proof.*, request.predicate
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)
  =(v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('active','ready','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')
    =($1||'discovery-g'||$2::text,$3,$4::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1) active
  ON (active.head,active.digest)=(v.release_head,v.release_digest)
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)
  =(0,v.definition,v.release_digest)
  AND coalesce(d.discovery_book_domain,semantic.discovery_read_domain(d.capture))=request.domain
  AND d.dependency_keys @> $8 AND d.coverage_keys @> $9
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration,s.route_digest)
  =(0,d.source_id,d.configuration,$5)
  AND s.family='global-subject-v1'
JOIN search.public_filter_registration r ON (r.partition_no,r.id,r.physical_target)
  =(0,v.registration,$1||'discovery-g'||$2::text) AND r.state='active'
CROSS JOIN LATERAL semantic.public_filter_exact_scope_coverage(r.physical_target,$3,d.read_definition,v.bootstrap,r.consumer) proof
WHERE request.predicate IS NOT NULL
  AND NOT EXISTS (SELECT FROM jsonb_array_elements($8) required WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=required))
  AND (proof.registration,proof.definition,proof.bootstrap)=(v.registration,v.definition,v.bootstrap)
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;

DROP FUNCTION semantic.discovery_book_original_settlement(text,text,text,uuid,uuid);
