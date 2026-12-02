-- The child proof was sealed with the claim. Recheck its exact parent, live
-- controls and paid copy, without decoding the old release or privacy ledger.
WITH point(target,incarnation,definition,bootstrap,consumer,receipt,generation,active_owner_epoch) AS (
  VALUES ($1::text,$2::text,$3::uuid,$4::uuid,$5::text,$6::jsonb,$7::bigint,$8::integer)
), held AS MATERIALIZED (
  SELECT point.*,w.*
  FROM point
  CROSS JOIN LATERAL jsonb_to_record(point.receipt->0)
    w(family text,"releaseHead" integer,tags jsonb,"tagCut" jsonb)
  WHERE jsonb_array_length(point.receipt)=1 AND w.family='discovery-book'
    AND CASE WHEN jsonb_typeof(w.tags)='array' THEN jsonb_array_length(w.tags) BETWEEN 1 AND 64 ELSE false END
)
SELECT b.bootstrap AS job,b.bootstrap,r.id AS registration,d.read_definition AS definition,r.consumer,
  r.coverage_generation AS generation,b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,
  tag_control.tag_change_keys,c.legacy_population_clock
FROM held i
JOIN search.discovery_book_view v ON v.partition_no=0
  AND (v.prefix,v.bootstrap,v.index_uuid,v.release_head)=
      (regexp_replace(i.target,'discovery-g[1-9][0-9]*$',''),i.bootstrap,i.incarnation,i."releaseHead")
  AND v.prefix||'discovery-g'||v.generation::text=i.target
JOIN search.discovery_generation g ON (g.partition_no,g.prefix,g.generation,g.index_uuid,g.incarnation)=
  (v.partition_no,v.prefix,v.generation,v.index_uuid,v.incarnation)
  AND g.state IN ('ready','active','retiring')
JOIN LATERAL (
  SELECT head,digest FROM semantic.definition_activation WHERE route=0 ORDER BY head DESC LIMIT 1
) release ON (release.head,release.digest)=(v.release_head,v.release_digest)
JOIN search.public_filter_registration r ON (r.partition_no,r.id)=(0,v.registration)
  AND r.state='active' AND r.physical_target=i.target AND r.coverage_generation=i.generation
  AND r.consumer=CASE WHEN v.definition=i.definition THEN i.consumer
    ELSE semantic.public_filter_mixed_consumer_for_definition(i.consumer,i.definition,v.definition) END
JOIN semantic.public_filter_read_definition d ON (d.partition_no,d.read_definition,d.release_digest)=(0,v.definition,v.release_digest)
JOIN semantic.public_filter_bootstrap b ON (b.partition_no,b.bootstrap,b.read_definition)=(0,v.bootstrap,v.definition)
  AND b.state='adopted' AND b.coverage_publication IS NULL AND b.publication_job IS NULL
  AND b.coverage_sealed AND b.coverage_after=4096 AND b.account_after=4096
/* discovery-book-withdrawal-parent-owner */
JOIN core.partition owner ON owner.partition_no=0 AND owner.epoch=b.owner_epoch AND owner.write_state='active'
/* end-discovery-book-withdrawal-parent-owner */
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN LATERAL (
  SELECT semantic.discovery_book_tag_cut_changes(i."tagCut",i.tags) AS tag_change_keys OFFSET 0
) tag_control ON tag_control.tag_change_keys IS NOT NULL
WHERE EXISTS (
  /* discovery-book-withdrawal-live */
);
