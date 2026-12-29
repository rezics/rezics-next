WITH input AS (
  SELECT $1::integer AS route,$2::uuid AS id,$3::text AS prefix,$4::bigint AS physical_generation,
    $5::bigint AS copy_position,$6::text AS index_uuid,$7::uuid AS incarnation
), parent AS MATERIALIZED (
  SELECT v.*,v.generation AS physical_generation,r.coverage_generation,d.coverage_keys
  FROM input i
  JOIN search.discovery_book_view v ON (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)=
    (0,i.prefix,i.physical_generation,i.index_uuid,i.incarnation)
  JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
    (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
    AND g.state IN ('ready','active','retiring')
  JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
    AND r.physical_target=v.prefix||'discovery-g'||v.generation::text AND r.state='active'
  JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=
    (0,v.definition,v.release_digest)
  JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,v.bootstrap,v.definition)
    AND b.state='adopted' AND b.snapshot_kind='pit' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
    AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
  JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
    AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
    AND (c.definition,c.consumer,c.generation,c.root)=(v.definition,r.consumer,b.coverage_generation,b.coverage_root)
  JOIN LATERAL (
    SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
  ) release ON (release.head,release.digest)=(v.release_head,v.release_digest)
  WHERE EXISTS (
    SELECT FROM search.discovery_copy copy
    WHERE (copy.route,copy.source_id,copy.prefix,copy.generation,copy.kind,copy.position)=
      (i.route,i.id,i.prefix,i.physical_generation,'schema:Book',i.copy_position)
      AND copy.settled AND copy.deleted AND copy.book_withdrawal_position IS NOT NULL
  )
    AND NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(r.id,r.coverage_generation))
), settled AS MATERIALIZED (
  SELECT p.*,delta.withdrawals->0 AS receipt
  FROM parent p CROSS JOIN input i
  CROSS JOIN LATERAL (
    /* discovery-book-withdrawal-evidence */
  ) delta
  WHERE delta.status='settled' AND jsonb_array_length(delta.withdrawals)=1
    AND (delta.withdrawals->0->>'route',delta.withdrawals->0->>'id')=(i.route::text,i.id::text)
)
UPDATE search.discovery_book_view v
SET withdrawal_generation=p.coverage_generation,settled_withdrawal=p.receipt
FROM settled p
WHERE (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation,v.release_head,v.release_digest,
    v.registration,v.definition,v.bootstrap,v.receiver_receipt)=
  (0,p.prefix,p.generation,p.index_uuid,p.incarnation,p.release_head,p.release_digest,
    p.registration,p.definition,p.bootstrap,p.receiver_receipt)
  AND (v.withdrawal_generation IS NULL OR v.withdrawal_generation <= p.coverage_generation)
  AND (v.withdrawal_generation,v.settled_withdrawal) IS DISTINCT FROM (p.coverage_generation,p.receipt);
