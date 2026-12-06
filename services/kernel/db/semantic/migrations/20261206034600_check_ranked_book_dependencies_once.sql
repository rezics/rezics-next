-- migrate:up

CREATE OR REPLACE FUNCTION semantic.discovery_book_bound_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_domain jsonb, requested_predicate jsonb, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb, source_consumer text, registered_definition text, source_id uuid, configuration uuid, release_digest text, capture text, dependency_keys jsonb, owner_epoch integer, source_position bigint)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT $7::jsonb AS domain,$8::jsonb AS predicate,$9::jsonb AS dependencies,$10::text[] AS coverage
  WHERE $8 IS NOT NULL AND jsonb_typeof($9)='array' AND '["domain","accounts"]'=ANY($10)
)
SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,proof.generation,
  proof.covered_generation,proof.coverage_root,proof.coverage_keys,request.predicate,proof.source_consumer,
  proof.registered_definition,proof.source_id,proof.configuration,proof.release_digest,proof.capture,
  proof.dependency_keys,proof.owner_epoch,proof.source_position
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
CROSS JOIN LATERAL semantic.discovery_book_original_binding(
  $1||'discovery-g'||$2::text,$3,v.registration,v.definition,v.bootstrap
) proof
WHERE request.predicate IS NOT NULL
  AND coalesce(proof.book_domain,semantic.discovery_read_domain(proof.capture))=request.domain
  AND proof.coverage_keys @> request.coverage
  AND proof.route_digest=$5 AND proof.source_family='global-subject-v1'
  AND NOT EXISTS (
    SELECT value FROM jsonb_array_elements(request.dependencies)
    EXCEPT
    SELECT value FROM jsonb_array_elements(proof.dependency_keys)
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;

-- migrate:down

CREATE OR REPLACE FUNCTION semantic.discovery_book_bound_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_domain jsonb, requested_predicate jsonb, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb, source_consumer text, registered_definition text, source_id uuid, configuration uuid, release_digest text, capture text, dependency_keys jsonb, owner_epoch integer, source_position bigint)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH requested AS MATERIALIZED (
  SELECT $7::jsonb AS domain,$8::jsonb AS predicate,$9::jsonb AS dependencies,$10::text[] AS coverage
  WHERE $8 IS NOT NULL AND jsonb_typeof($9)='array' AND '["domain","accounts"]'=ANY($10)
)
SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,proof.generation,
  proof.covered_generation,proof.coverage_root,proof.coverage_keys,request.predicate,proof.source_consumer,
  proof.registered_definition,proof.source_id,proof.configuration,proof.release_digest,proof.capture,
  proof.dependency_keys,proof.owner_epoch,proof.source_position
FROM requested request
JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_digest)
  =(0,$1,$2,$3,$4,$6)
CROSS JOIN LATERAL semantic.discovery_book_original_binding(
  $1||'discovery-g'||$2::text,$3,v.registration,v.definition,v.bootstrap
) proof
WHERE request.predicate IS NOT NULL
  AND coalesce(proof.book_domain,semantic.discovery_read_domain(proof.capture))=request.domain
  AND proof.dependency_keys @> request.dependencies AND proof.coverage_keys @> request.coverage
  AND proof.route_digest=$5 AND proof.source_family='global-subject-v1'
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(request.dependencies) required WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(proof.dependency_keys) enrolled WHERE enrolled=required))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;
