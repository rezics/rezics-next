WITH input AS NOT MATERIALIZED (
  SELECT :prefix::text AS prefix, :generation::bigint AS generation, :uuid::text AS uuid,
    :allocation::uuid AS allocation, :bootstrap::uuid AS bootstrap,
    :registration_id::text AS registration_id, :consumer::text AS consumer, :definition_id::uuid AS definition_id
), named_bootstrap AS MATERIALIZED (
  SELECT h.baseline_bootstrap
  FROM input i
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,i.registration_id)
    AND r.state='active' AND r.consumer=i.consumer
  JOIN search.public_filter_coverage_home h ON (h.partition_no,h.registration,h.source_home)=(0,r.id,0)
)
SELECT r.id AS registration,b.bootstrap::text,d.read_definition::text AS definition,
  d.release_digest,meaning.head AS release_head,c.root AS enrollment_root,r.coverage_generation::text AS receiver_generation,
  settlement.evidence->'fence'->>'engineCheckpoint' AS engine_checkpoint,
  o.consumer_work IS NOT NULL AS can_replay,
  encode(sha256(convert_to(jsonb_build_array(o.observation,e.id,home.acknowledged_settlement,
    seal.verified_root,settlement.evidence,topology.generation,s.source_id,s.configuration,s.owner_epoch,
    copies.copy_revision,writer.revisions)::text,'UTF8')),'hex') AS receiver_receipt
FROM input i
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation)=(0,i.prefix,i.generation)
  AND g.state IN ('reconciling','ready') AND (g.index_uuid,g.incarnation)=(i.uuid,i.allocation)
JOIN search.public_filter_target t ON (t.partition_no,t.physical_target)=(0,g.prefix||'discovery-g'||g.generation::text)
  AND t.incarnation=g.index_uuid AND g.capability->>'physicalTarget'=t.physical_target
  AND g.capability->>'uuid'=t.incarnation AND g.capability->>'incarnation'=g.incarnation::text
JOIN search.retained_copy_directory copies
  ON (copies.partition_no,copies.physical_target,copies.incarnation)=(t.partition_no,t.physical_target,t.incarnation)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap)=(0,COALESCE(i.bootstrap,(SELECT baseline_bootstrap FROM named_bootstrap)))
  AND b.snapshot_kind='pit' AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.account_after=4096 AND b.coverage_after=4096
JOIN search.public_filter_observation o ON (o.partition_no,o.observation)=(0,b.queried)
  AND o.state='open' AND o.consumer_bootstrap='0:'||b.bootstrap::text
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,o.registration)
  AND r.state='active' AND r.physical_target=t.physical_target AND r.consumer=b.consumer
  AND (i.registration_id IS NULL OR (r.id,r.consumer)=(i.registration_id,i.consumer))
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
  AND (i.definition_id IS NULL OR d.read_definition=i.definition_id)
  AND '["domain","accounts"]'=ANY(d.coverage_keys)
  AND semantic.discovery_read_domain(d.capture) IS NOT NULL
JOIN semantic.public_filter_source s ON (s.partition_no,s.source_id,s.configuration)=(0,d.source_id,d.configuration)
JOIN LATERAL (
  SELECT jsonb_agg(jsonb_build_array(a.lane,a.revision) ORDER BY a.lane) AS revisions
  FROM search.public_filter_repair_authority a WHERE a.physical_target=t.physical_target
) writer ON true
JOIN core.partition p ON p.partition_no=0 AND p.write_state='active' AND p.epoch=b.owner_epoch AND p.epoch=s.owner_epoch
JOIN core.partition_coverage topology ON topology.singleton
JOIN LATERAL (
  SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) meaning ON meaning.digest=d.release_digest
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND (c.generation,c.root,c.definition,c.consumer)=(b.coverage_generation,b.coverage_root,d.read_definition,r.consumer)
  AND c.population_protocol=1 AND NOT c.ack_retired AND c.after_home=4096
JOIN LATERAL search.public_filter_original_home(0,r.id,b.bootstrap,4095) tail ON tail.root=c.root
JOIN LATERAL semantic.public_filter_effective_homes(r.id,b.bootstrap,0,1) home
  ON home.acknowledged_baseline=b.bootstrap AND home.acknowledged_observation=o.observation
  AND home.source_epoch=p.epoch AND NOT home.behind
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,home.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN LATERAL (
  SELECT semantic.public_filter_native_json(e.repair_settlement::jsonb) AS evidence OFFSET 0
) settlement ON settlement.evidence->>'id'=home.acknowledged_settlement
  AND settlement.evidence->>'execution'=e.id AND settlement.evidence->>'bootstrap'=o.consumer_bootstrap
  AND settlement.evidence->>'closed'='true' AND settlement.evidence->'frontier'='null'::jsonb
  AND settlement.evidence->'fence'->>'incarnation'=t.incarnation
  AND settlement.evidence->'fence'->>'allocation'=g.incarnation::text
  AND settlement.evidence->'fence'->>'sourceEpoch'=p.epoch::text
  AND settlement.evidence->'fence'->>'writeAlias'=t.physical_target||'-write'
JOIN semantic.public_filter_repair_step seal ON (seal.partition_no,seal.bootstrap,seal.execution)=(0,b.bootstrap,e.id)
  AND seal.complete AND seal.verified_root IS NOT NULL AND seal.verified_next IS NULL AND seal.ack_after=4096
WHERE NOT EXISTS (SELECT FROM semantic.public_filter_effective_homes(r.id,b.bootstrap,NULL,1))
  AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(r.id,r.coverage_generation))
  AND NOT search.discovery_replacement_physical_pending(g.prefix,g.generation,t.physical_target)
  AND (SELECT count(*) FROM search.public_filter_coverage_home h
    JOIN core.partition home_owner ON home_owner.partition_no=h.source_home
      AND home_owner.epoch=h.source_epoch AND home_owner.write_state='active' AND home_owner.moved_to IS NULL
    WHERE (h.partition_no,h.registration,h.baseline_bootstrap)=(0,r.id,b.bootstrap)
      AND h.source_home BETWEEN 0 AND 4095)=4096
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(d.coverage_keys))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced)
LIMIT 1;
