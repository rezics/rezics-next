-- Resolve the published parent independently of current dirty homes. The old
-- home-zero ACK still names the original settlement, including when home zero
-- is one of the homes covered by the withdrawal suffix.
WITH RECURSIVE placement AS MATERIALIZED (
  SELECT generation FROM core.partition_coverage WHERE singleton /* book-withdrawal-ready-placement */
), parent AS MATERIALIZED (
  SELECT named.* FROM placement
  CROSS JOIN LATERAL semantic.discovery_book_withdrawal_parent($1,$2,$3,$4,$5) named
), filters(node) AS (
  SELECT root FROM parent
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
