-- migrate:up

-- Return attachment inputs from the same native snapshot as the settled original.
-- The second READ COMMITTED command still owns current rank and PIT admission.
CREATE FUNCTION semantic.discovery_book_original_binding(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], source_consumer text, registered_definition text, source_id uuid, configuration uuid, route_digest text, source_family text, release_digest text, capture text, dependency_keys jsonb, book_domain jsonb, owner_epoch integer, source_position bigint, legacy_population_clock boolean)
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
SELECT b.bootstrap,b.bootstrap,r.id,d.read_definition,r.consumer,r.coverage_generation,
  b.coverage_generation,b.coverage_root,d.coverage_keys,b.consumer,r.definition,s.source_id,s.configuration,
  s.route_digest,s.family,d.release_digest,d.capture,d.dependency_keys,d.discovery_book_domain,
  p.epoch,p.position,c.legacy_population_clock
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
$_$;

CREATE OR REPLACE FUNCTION semantic.discovery_book_original_settlement(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE STRICT ROWS 1
    AS $_$
SELECT proof.job,proof.bootstrap,proof.registration,proof.definition,proof.consumer,
  proof.generation,proof.covered_generation,proof.coverage_root,proof.coverage_keys
FROM semantic.discovery_book_original_binding($1,$2,$3,$4,$5) proof
$_$;

DROP FUNCTION semantic.discovery_book_request_parent(text,bigint,text,uuid,text,text,text,jsonb,text[]);

CREATE FUNCTION semantic.discovery_book_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb, source_consumer text, registered_definition text, source_id uuid, configuration uuid, release_digest text, capture text, dependency_keys jsonb, owner_epoch integer, source_position bigint)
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
  AND proof.dependency_keys @> $8 AND proof.coverage_keys @> $9
  AND proof.route_digest=$5 AND proof.source_family='global-subject-v1'
  AND NOT EXISTS (SELECT FROM jsonb_array_elements($8) required WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(proof.dependency_keys) enrolled WHERE enrolled=required))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(proof.registration,proof.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(proof.coverage_keys))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(proof.registration,proof.generation))
  AND NOT semantic.public_filter_population_is_fenced()
LIMIT 1
$_$;

CREATE OR REPLACE FUNCTION semantic.attach_discovery_book_request(prefix text, physical_generation bigint, index_uuid text, allocation uuid, route_digest text, meaning_digest text, request_capture text, dependencies jsonb, requested_coverage text[], attempt uuid, deadline bigint) RETURNS TABLE(bootstrap text, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, book_request_capture text, registration text, registered_definition text, source_id text, configuration text, release_digest text, capture text, dependency_keys jsonb)
    LANGUAGE sql
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH parent AS MATERIALIZED (
  SELECT proof.* FROM semantic.discovery_book_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9) proof
), attached AS (
  INSERT INTO semantic.public_filter_bootstrap(
    partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
    owner_epoch,source_position,state,coverage_generation,coverage_publication,book_request_capture
  )
  SELECT 0,$10,p.definition,'book-request:'||$10::text,p.source_consumer,'pit',pg_current_snapshot(),
    p.owner_epoch,p.source_position,'begun',p.generation,p.bootstrap,$7 FROM parent p
  WHERE $11>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING public_filter_bootstrap.*
), claimed AS (
  INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
  SELECT 0,p.registration,a.bootstrap,$11,$1,$11 FROM parent p,attached a
  RETURNING public_filter_pit_claim.bootstrap
)
SELECT a.bootstrap::text,a.read_definition::text,a.consumer,a.snapshot_kind,a.owner_epoch,a.state,a.queried,
  a.coverage_publication::text,a.coverage_generation::text,NULL::text,a.book_request_capture,
  p.registration,p.registered_definition,p.source_id::text,p.configuration::text,p.release_digest,p.capture,p.dependency_keys
FROM attached a JOIN claimed c USING(bootstrap) CROSS JOIN parent p
$_$;

-- migrate:down

DROP FUNCTION semantic.discovery_book_request_parent(text,bigint,text,uuid,text,text,text,jsonb,text[]);

CREATE OR REPLACE FUNCTION semantic.discovery_book_original_settlement(target text, index_uuid text, registration_id text, definition_id uuid, parent_id uuid) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[])
    LANGUAGE sql STABLE STRICT ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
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
$_$;

CREATE FUNCTION semantic.discovery_book_request_parent(requested_prefix text, requested_generation bigint, requested_uuid text, requested_incarnation uuid, requested_route_digest text, requested_release text, requested_capture text, requested_dependencies jsonb, requested_coverage text[]) RETURNS TABLE(job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], rank_predicate jsonb)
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

CREATE OR REPLACE FUNCTION semantic.attach_discovery_book_request(prefix text, physical_generation bigint, index_uuid text, allocation uuid, route_digest text, meaning_digest text, request_capture text, dependencies jsonb, requested_coverage text[], attempt uuid, deadline bigint) RETURNS TABLE(bootstrap text, read_definition text, consumer text, snapshot_kind text, owner_epoch integer, state text, queried text, coverage_publication text, coverage_generation text, withdrawal_digest text, book_request_capture text, registration text, registered_definition text, source_id text, configuration text, release_digest text, capture text, dependency_keys jsonb)
    LANGUAGE sql
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $_$
WITH parent AS MATERIALIZED (
  SELECT proof.*,b.consumer AS source_consumer,r.definition AS registered_definition,d.source_id,d.configuration,
    d.release_digest,d.capture,d.dependency_keys,p.epoch,p.position
  FROM semantic.discovery_book_request_parent($1,$2,$3,$4,$5,$6,$7,$8,$9) proof
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,proof.bootstrap)
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,proof.definition)
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,proof.registration)
  JOIN core.partition p ON (p.partition_no,p.epoch,p.write_state)=(0,b.owner_epoch,'active')
), attached AS (
  INSERT INTO semantic.public_filter_bootstrap(
    partition_no,bootstrap,read_definition,request_key,consumer,snapshot_kind,native_snapshot,
    owner_epoch,source_position,state,coverage_generation,coverage_publication,book_request_capture
  )
  SELECT 0,$10,p.definition,'book-request:'||$10::text,p.source_consumer,'pit',pg_current_snapshot(),
    p.epoch,p.position,'begun',p.generation,p.bootstrap,$7 FROM parent p
  WHERE $11>floor(extract(epoch FROM clock_timestamp())*1000)::bigint
  RETURNING public_filter_bootstrap.*
), claimed AS (
  INSERT INTO search.public_filter_pit_claim(partition_no,registration,bootstrap,deadline,target_prefix,retry_after)
  SELECT 0,p.registration,a.bootstrap,$11,$1,$11 FROM parent p,attached a
  RETURNING public_filter_pit_claim.bootstrap
)
SELECT a.bootstrap::text,a.read_definition::text,a.consumer,a.snapshot_kind,a.owner_epoch,a.state,a.queried,
  a.coverage_publication::text,a.coverage_generation::text,NULL::text,a.book_request_capture,
  p.registration,p.registered_definition,p.source_id::text,p.configuration::text,p.release_digest,p.capture,p.dependency_keys
FROM attached a JOIN claimed c USING(bootstrap) CROSS JOIN parent p
$_$;

DROP FUNCTION semantic.discovery_book_original_binding(text,text,text,uuid,uuid);
