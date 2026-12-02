-- The child proof was sealed with the claim. Recheck its exact parent, live
-- controls and paid copy, without decoding the old release or privacy ledger.
WITH point(target,incarnation,definition,bootstrap,consumer,receipt,generation) AS (
  VALUES ($1::text,$2::text,$3::uuid,$4::uuid,$5::text,$6::jsonb,$7::bigint)
), held AS MATERIALIZED (
  SELECT point.*,w.*
  FROM point
  CROSS JOIN LATERAL jsonb_to_record(point.receipt->0)
    w(family text,"releaseHead" integer,home integer,epoch integer,"position" bigint,
      route integer,id uuid,visibility text,revision bigint,command bigint,tags jsonb)
  WHERE jsonb_array_length(point.receipt)=1 AND w.family='discovery-book'
    AND CASE WHEN jsonb_typeof(w.tags)='array' THEN jsonb_array_length(w.tags) BETWEEN 1 AND 64 ELSE false END
)
SELECT b.bootstrap AS job,b.bootstrap,r.id AS registration,d.read_definition AS definition,r.consumer,
  r.coverage_generation AS generation,b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys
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
JOIN core.partition owner ON owner.partition_no=0 AND owner.epoch=b.owner_epoch AND owner.write_state='active'
JOIN search.public_filter_coverage_preparation c ON (c.partition_no,c.registration,c.bootstrap)=(0,r.id,b.bootstrap)
  AND c.ack_protocol=0 AND c.population_protocol=1 AND c.after_home=4096 AND NOT c.ack_retired
  AND (c.definition,c.consumer,c.generation,c.root)=(d.read_definition,r.consumer,b.coverage_generation,b.coverage_root)
JOIN search.public_filter_coverage_baseline base
  ON (base.partition_no,base.registration,base.bootstrap,base.source_home,base.source_epoch)=(0,r.id,b.bootstrap,i.home,i.epoch)
  AND base.source_position+1=i.position
JOIN core.partition source ON source.partition_no=i.home AND source.epoch=i.epoch AND source.write_state='active'
JOIN semantic.public_filter_privacy_head h ON (h.partition_no,h.owner_epoch,h.position)=(i.home,i.epoch,i.position)
  AND NOT h.population_fenced
JOIN search.discovery_copy copy ON (copy.route,copy.source_id,copy.prefix,copy.generation,copy.kind)=
  (i.route,i.id,v.prefix,v.generation,'schema:Book')
  AND (copy.book_withdrawal_epoch,copy.book_withdrawal_position,copy.book_withdrawal_revision,copy.book_withdrawal_command)=
      (i.epoch,i.position,i.revision,i.command)
  AND copy.deleted AND copy.settled
JOIN semantic.subject own ON (own.route,own.subject_id,own.security_revision,own.visibility)=(i.route,i.id,i.revision,i.visibility)
  AND own.type='schema:Book'
WHERE (
    SELECT count(*)=1 AND bool_and(changed.source_home=i.home AND changed.acknowledged_position=base.source_position
      AND semantic.public_filter_book_withdrawal_covers(changed,b.bootstrap,i.receipt))
    FROM semantic.public_filter_effective_homes(r.id,b.bootstrap,NULL,2) changed
  )
  AND NOT EXISTS (SELECT FROM semantic.public_filter_privacy_pending WHERE live AND input_key=ANY(d.coverage_keys))
  AND NOT semantic.public_filter_population_is_fenced()
  AND NOT EXISTS (
    SELECT FROM jsonb_array_elements_text(i.tags) requested(id)
    CROSS JOIN LATERAL (SELECT requested.id::uuid AS id OFFSET 0) tag
    LEFT JOIN semantic.search_subject s ON (s.route,s.subject_id)=
      (get_byte(uuid_send(tag.id),10)*256+get_byte(uuid_send(tag.id),11),tag.id)
    LEFT JOIN core.partition p ON p.partition_no=s.route/16 AND p.write_state='active' AND p.moved_to IS NULL
    LEFT JOIN LATERAL (
      SELECT target FROM semantic.redirect WHERE (route,subject_id)=(s.route,s.subject_id)
      ORDER BY sequence DESC LIMIT 1
    ) redirect ON true
    WHERE p.partition_no IS NULL OR s.visibility IS DISTINCT FROM 'visible'
      OR s.type IS DISTINCT FROM 'skos:Concept' OR redirect.target IS NOT NULL
  );
