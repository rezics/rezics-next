-- Resolve the published parent independently of current dirty homes. The old
-- home-zero ACK still names the original settlement, including when home zero
-- is one of the homes covered by the withdrawal suffix.
WITH RECURSIVE placement AS MATERIALIZED (
  SELECT generation FROM core.partition_coverage WHERE singleton /* book-withdrawal-ready-placement */
), child AS MATERIALIZED (
  SELECT *,semantic.public_filter_native_json(capture::jsonb)->'filterDocument' AS root
  FROM semantic.public_filter_read_definition
  WHERE (partition_no,read_definition)=(0,$3) AND semantic.discovery_book_view_capture(capture)
    AND '["domain","accounts"]'=ANY(coverage_keys)
    AND EXISTS (SELECT FROM placement)
), filters(node) AS (
  SELECT root FROM child
  UNION ALL
  SELECT descendant FROM filters
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(node->'and','[]'::jsonb)) descendant
), requested_tags AS MATERIALIZED (
  SELECT DISTINCT value,CASE WHEN pg_input_is_valid(value,'uuid') THEN value::uuid END AS id
  FROM filters
  CROSS JOIN LATERAL jsonb_array_elements_text(CASE WHEN node#>>'{statement,property}'='schema:keywords'
    THEN node#>'{statement,in}' ELSE '[]'::jsonb END) value
), canonical_tags AS MATERIALIZED (
  -- Charge eligibility probes only for the canonical literal the owner can verify.
  SELECT value,id FROM requested_tags WHERE value=id::text
), direct_tags AS MATERIALIZED (
  SELECT tags.value,s.subject_id
  FROM canonical_tags tags
  /* book-withdrawal-tag-proof */
  JOIN semantic.search_subject s ON (s.route,s.subject_id)=
    (get_byte(uuid_send(tags.id),10)*256+get_byte(uuid_send(tags.id),11),tags.id)
    AND s.visibility='visible' AND s.type='skos:Concept'
  JOIN core.partition owner ON owner.partition_no=s.route/16 AND owner.write_state='active' AND owner.moved_to IS NULL
  LEFT JOIN LATERAL (
    SELECT target FROM semantic.redirect WHERE (route,subject_id)=(s.route,s.subject_id)
    ORDER BY sequence DESC LIMIT 1
  ) redirect ON true
  WHERE redirect.target IS NULL
  /* end-book-withdrawal-tag-proof */
), tag_cut AS MATERIALIZED (
  SELECT jsonb_build_object('placement',p.generation,'revisions',clock.revisions) AS cut
  FROM placement p
  CROSS JOIN (
    SELECT jsonb_agg(revision::text ORDER BY lane) AS revisions
    FROM semantic.discovery_book_tag_revision HAVING count(*)=8
  ) clock
), parent AS MATERIALIZED (
  SELECT view.prefix,view.generation AS physical_generation,b.bootstrap AS job,b.bootstrap,r.id AS registration,
    d.read_definition AS definition,r.consumer,r.coverage_generation AS generation,
    b.coverage_generation AS covered_generation,b.coverage_root,d.coverage_keys,view.release_head,
    view.withdrawal_generation,view.settled_withdrawal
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
    AND semantic.discovery_book_view_capture(d.capture)
    AND semantic.discovery_read_domain(d.capture)=semantic.discovery_read_domain(ca.capture)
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
)
SELECT p.job,p.bootstrap,p.registration,p.definition,p.consumer,p.generation,p.covered_generation,p.coverage_root,
  p.coverage_keys,delta.status,delta.from_publication,
  coalesce((
    SELECT jsonb_agg(receipt || jsonb_build_object(
      'family','discovery-book','releaseHead',p.release_head,
      'tags',(SELECT jsonb_agg(subject_id ORDER BY subject_id) FROM direct_tags),
      'tagCut',tag_cut.cut
    ) ORDER BY ordinal)
    FROM jsonb_array_elements(delta.withdrawals) WITH ORDINALITY w(receipt,ordinal)
  ),'[]'::jsonb) AS withdrawals
FROM parent p
CROSS JOIN tag_cut
CROSS JOIN LATERAL (
  WITH published AS MATERIALIZED (
    SELECT 'settled'::text AS status,jsonb_build_array(p.settled_withdrawal) AS withdrawals,true AS from_publication
    WHERE p.withdrawal_generation=p.generation
      AND semantic.discovery_book_withdrawal_is_current(
        p.settled_withdrawal,p.registration,p.bootstrap,p.prefix,p.physical_generation,p.coverage_keys)
  )
  SELECT * FROM published
  UNION ALL
  SELECT previous.*,false AS from_publication FROM (
    /* discovery-book-withdrawal-evidence */
  ) previous
  WHERE NOT EXISTS (SELECT FROM published)
) delta
WHERE NOT EXISTS (SELECT FROM search.public_filter_first_change_v1(p.registration,p.generation))
  AND (delta.status<>'settled' OR jsonb_array_length(delta.withdrawals)=1)
  AND EXISTS (SELECT FROM direct_tags)
  AND NOT EXISTS (SELECT value FROM requested_tags EXCEPT SELECT value FROM direct_tags)
  AND NOT EXISTS (
    SELECT FROM direct_tags tag JOIN LATERAL jsonb_array_elements(delta.withdrawals) w
      ON tag.subject_id::text=w->>'id'
  );
