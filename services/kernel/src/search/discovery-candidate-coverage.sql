WITH input AS NOT MATERIALIZED (
  SELECT :prefix::text AS prefix, :generation::bigint AS generation, :uuid::text AS uuid,
    :allocation::uuid AS allocation, :bootstrap::uuid AS bootstrap,
    :registration_id::text AS registration_id, :consumer::text AS consumer, :definition_id::uuid AS definition_id,
    :book_view::boolean AS book_view, :publish_book_view::boolean AS publish_book_view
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
  COALESCE(settlement.evidence->'fence'->>'evidenceRevision'=verification.evidence_revision::text,false) AS retention_current,
  encode(sha256(convert_to(jsonb_build_array(o.observation,e.id,home.acknowledged_settlement,
    seal.verified_root,settlement.evidence,topology.generation,s.source_id,s.configuration,s.owner_epoch,
    copies.copy_revision,writer.revisions,verification.evidence_revision)::text,'UTF8')),'hex') AS receiver_receipt,
  original_clock.incarnation AS privacy_baseline_clock,original_clock.continuity::text AS privacy_baseline_continuity,
  live_privacy.lineage AS privacy_head_lineage,live_privacy.ranges AS privacy_head_ranges
FROM input i
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation)=(0,i.prefix,i.generation)
  AND (g.index_uuid,g.incarnation)=(i.uuid,i.allocation)
  AND (g.state IN ('reconciling','ready') OR (i.book_view AND (g.state='active' OR
    (g.state='retiring' AND search.discovery_book_view_bound(g.prefix,g.generation,g.index_uuid,g.incarnation)))))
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
  AND r.state='active' AND r.physical_target=t.physical_target
  -- Semantic bootstrap and Search registration use different scalar tags.
  AND semantic.public_filter_native_json(r.consumer::jsonb)=semantic.public_filter_native_json(b.consumer::jsonb)
  AND (i.registration_id IS NULL OR (r.id,r.consumer)=(i.registration_id,i.consumer))
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition)=(0,b.read_definition)
  AND (i.definition_id IS NULL OR d.read_definition=i.definition_id)
  AND '["domain","accounts"]'=ANY(d.coverage_keys)
  AND (semantic.discovery_read_domain(d.capture) IS NOT NULL OR
       (NOT i.book_view AND semantic.public_filter_feed_domain(
          d.capture,d.coverage_keys,d.dependency_keys,true)->>'feedIntroductions'='subjects'))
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
  AND c.population_protocol=1 AND c.ack_protocol=0 AND c.subscription_protocol=0
  AND NOT c.ack_retired AND c.after_home=4096
LEFT JOIN LATERAL (
  SELECT clock.incarnation,clock.continuity FROM search.public_filter_ack_home_clock clock
  WHERE i.publish_book_view AND c.legacy_population_clock
    AND (clock.bootstrap,clock.first_home,clock.width)=(c.bootstrap,0,4096)
    AND (clock.partition_no,clock.registration)=(c.partition_no,c.registration)
  OFFSET 0
) original_clock ON true
LEFT JOIN LATERAL (
  SELECT proof.* FROM search.discovery_book_live_privacy() proof
  WHERE original_clock.incarnation IS NOT NULL
    -- Loss of a source range changes its stamp once. A missing range cannot
    -- attest later changes, so publication requires every range to exist.
    AND (SELECT count(*) FROM semantic.subject_access_range_revision_v1)=128
  OFFSET 0
) live_privacy ON true
JOIN search.public_filter_coverage_baseline tail
  ON (tail.partition_no,tail.registration,tail.bootstrap,tail.source_home)=(0,r.id,b.bootstrap,4095) AND tail.root=c.root
JOIN search.public_filter_coverage_home home ON (home.partition_no,home.registration,home.source_home)=(0,r.id,0)
  AND home.acknowledged_baseline=b.bootstrap AND home.acknowledged_observation=o.observation
  AND home.source_epoch=p.epoch AND NOT home.behind
JOIN search.public_filter_execution e ON (e.partition_no,e.observation,e.id)=(0,o.observation,home.acknowledged_execution)
  AND e.repair_settlement IS NOT NULL
JOIN search.public_filter_repair_verification verification
  ON (verification.partition_no,verification.observation,verification.execution)=(e.partition_no,e.observation,e.id)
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
WHERE NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(r.id,r.coverage_generation))
  AND NOT search.discovery_replacement_physical_pending(g.prefix,g.generation,t.physical_target)
  -- Each key join returns at most one row per home. Require the full prefix
  -- and a true comparison for every row, including nullable ACK operands.
  AND (SELECT count(*)=4096 AND bool_and((
      home_owner.epoch=h.source_epoch AND home_owner.write_state='active' AND home_owner.moved_to IS NULL
      AND base.source_epoch=h.source_epoch
      AND (base.source_position,base.native_enqueue_revision)=(h.acknowledged_position,h.acknowledged_native_enqueue)
      AND base.native_revision IS NOT DISTINCT FROM h.acknowledged_native_revision
      AND base.native_claim_revision IS NOT DISTINCT FROM h.acknowledged_native_claim_revision
      AND (enrollment.registration_partition,enrollment.registration,enrollment.read_definition,enrollment.owner_epoch,
        enrollment.source_position,enrollment.creation_position,enrollment.native_enqueue_revision,enrollment.receipt)=
        (0,r.id,d.read_definition,base.source_epoch,base.source_position,base.creation_position,
          base.native_enqueue_revision,base.receipt)
      AND enrollment.complete
      AND enrollment.native_revision IS NOT DISTINCT FROM base.native_revision
      AND enrollment.native_claim_revision IS NOT DISTINCT FROM base.native_claim_revision
      AND enrollment.creation_consumer=creation.consumer
      AND creation.position<=enrollment.creation_position
      AND (creation.epoch IS NULL OR creation.epoch=enrollment.owner_epoch)
      AND privacy.owner_epoch=h.source_epoch AND privacy.position>=base.source_position AND NOT privacy.population_fenced
      AND h.baseline_bootstrap=b.bootstrap
      AND (h.acknowledged_baseline,h.acknowledged_observation,h.acknowledged_execution,h.acknowledged_settlement)=
        (b.bootstrap,o.observation,e.id,home.acknowledged_settlement)
      AND NOT h.behind
    ) IS TRUE)
    FROM search.public_filter_coverage_home h
    JOIN core.partition home_owner ON home_owner.partition_no=h.source_home
    JOIN search.public_filter_coverage_baseline base
      ON (base.partition_no,base.registration,base.bootstrap,base.source_home)=(0,r.id,b.bootstrap,h.source_home)
    JOIN semantic.public_filter_home_enrollment enrollment
      ON (enrollment.partition_no,enrollment.bootstrap)=(h.source_home,b.bootstrap)
    JOIN core.consumer_checkpoint creation
      ON (creation.partition_no,creation.consumer)=(h.source_home,'public_filter_'||replace(b.bootstrap::text,'-',''))
    JOIN semantic.public_filter_privacy_head privacy ON privacy.partition_no=h.source_home
    WHERE (h.partition_no,h.registration)=(0,r.id) AND h.source_home BETWEEN 0 AND 4095)
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(d.coverage_keys))
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_head WHERE population_fenced)
LIMIT 1;
