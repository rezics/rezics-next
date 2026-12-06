-- migrate:up

-- Plan the named parent's keyed proof independently of capture, on the same snapshot.
CREATE FUNCTION semantic.discovery_book_withdrawal_parent(target text, incarnation text, child_definition uuid, parent_bootstrap uuid, encoded_consumer text) RETURNS TABLE(prefix text, physical_generation bigint, job uuid, bootstrap uuid, registration text, definition uuid, consumer text, generation bigint, covered_generation bigint, coverage_root text, coverage_keys text[], release_head integer, withdrawal_generation bigint, settled_withdrawal jsonb, root jsonb)
    LANGUAGE sql STABLE ROWS 1
    SET plan_cache_mode TO 'force_generic_plan'
    SET join_collapse_limit TO '1'
    SET from_collapse_limit TO '1'
    AS $$
WITH child AS MATERIALIZED (
  SELECT d.*,semantic.public_filter_native_json(d.capture::jsonb)->'filterDocument' AS root,
    semantic.discovery_book_view_domain(d.capture) AS domain
  FROM semantic.public_filter_read_definition d
  WHERE (partition_no,read_definition)=(0,$3)
    AND '["domain","accounts"]'=ANY(coverage_keys)
)
SELECT view.prefix,view.generation AS physical_generation,b.bootstrap AS job,b.bootstrap,r.id AS registration,
  d.read_definition AS definition,r.consumer,r.coverage_generation AS generation,
  b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,view.release_head,
  view.withdrawal_generation,view.settled_withdrawal,ca.root
FROM child ca
JOIN search.discovery_book_view view ON view.partition_no=0 AND view.release_digest=ca.release_digest
  AND view.prefix=regexp_replace($1,'discovery-g[1-9][0-9]*$','')
  AND view.prefix||'discovery-g'||view.generation::text=$1 AND view.index_uuid=$2
  AND ($4::uuid IS NULL OR view.bootstrap=$4)
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
    (view.partition_no,view.prefix,view.generation,view.index_uuid,view.incarnation)
  AND g.state IN ('ready','active','retiring')
  AND (g.capability->>'physicalTarget',g.capability->>'uuid',g.capability->>'incarnation')=($1,$2,g.incarnation::text)
JOIN LATERAL (SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1)
  active ON (active.head,active.digest)=(view.release_head,view.release_digest)
JOIN semantic.definition_release release ON (release.route,release.digest)=(0,active.digest)
  -- Positive keyword matching reads the exact requested stored value. A
  -- directly visible tag cannot traverse the withdrawn Book, and historical
  -- qualifiers must still be declared with the same datatype in this release.
  AND release.body#>'{properties,schema:keywords,targets}'='["skos:Concept"]'::jsonb
  AND release.body#>>'{properties,schema:keywords,datatype}'='wikibase-item'
  AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(coalesce(release.body#>'{properties,schema:keywords,qualifiers}','[]'::jsonb)) qualifier
    WHERE (release.body#>>ARRAY['properties',qualifier,'datatype'] IN ('quantity','string')) IS NOT TRUE
  )
  AND ((release.body#>'{types,schema:Book,bases}') ? 'skos:Concept') IS FALSE
  AND release.body#>>'{properties,schema:wordCount,datatype}'='quantity'
  AND release.body#>'{properties,schema:wordCount,relation}' IS NULL
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,view.definition)
  AND (d.source_id,d.configuration,d.release_digest)=(ca.source_id,ca.configuration,ca.release_digest)
  AND semantic.discovery_book_view_domain(d.capture)=ca.domain
  AND d.coverage_keys @> ca.coverage_keys AND d.dependency_keys @> ca.dependency_keys
  AND NOT EXISTS (SELECT FROM jsonb_array_elements(ca.dependency_keys) k WHERE NOT EXISTS (
    SELECT FROM jsonb_array_elements(d.dependency_keys) enrolled WHERE enrolled=k))
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,view.registration)
  AND r.state='active' AND r.physical_target=$1 AND r.consumer=CASE WHEN ca.read_definition=d.read_definition THEN $5
    ELSE semantic.public_filter_mixed_consumer_for_definition($5,ca.read_definition,d.read_definition) END
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target,t.incarnation)=(0,$1,$2)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,view.bootstrap)
  AND b.read_definition=d.read_definition AND b.state='adopted' AND b.snapshot_kind='pit'
  AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
  AND h.baseline_bootstrap=b.bootstrap AND h.acknowledged_baseline=b.bootstrap
  AND h.acknowledged_observation=b.queried
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.state='open' AND o.registration=r.id AND o.consumer_bootstrap='0:'||b.bootstrap::text
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,h.acknowledged_execution)
JOIN LATERAL (SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0) settled
  ON settled.evidence->>'id'=h.acknowledged_settlement AND settled.evidence->>'execution'=e.id
  AND settled.evidence->>'bootstrap'=o.consumer_bootstrap AND settled.evidence->>'closed'='true'
  AND settled.evidence->'frontier'='null'::jsonb AND settled.evidence->'fence'->>'incarnation'=t.incarnation
  AND settled.evidence->'fence'->>'allocation'=g.incarnation::text
  AND settled.evidence->'fence'->>'sourceEpoch'=b.owner_epoch::text
  AND settled.evidence->'fence'->>'writeAlias'=t.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN core.partition p ON p.partition_no=0 AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch
  AND p.epoch=h.source_epoch AND p.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN search.public_filter_coverage_baseline tail
  ON (tail.partition_no,tail.registration,tail.bootstrap,tail.source_home)=(0,r.id,b.bootstrap,4095) AND tail.root=c.root
$$;

-- migrate:down
DROP FUNCTION semantic.discovery_book_withdrawal_parent(text,text,uuid,uuid,text);
