-- Keep the saved order. Any missing point makes the entire packet stale.
WITH pinned AS MATERIALIZED (
  SELECT h.route,h.collection_id,h.generation,h.build
  FROM library.collection_title_index h
  JOIN library.collection_title_publication p ON p.singleton AND p.epoch=h.publication
  WHERE (h.route,h.collection_id)=(:route::integer,:collection_id::uuid)
    AND h.owner_account_id=:owner_id::uuid AND h.generation=:generation::uuid
    AND h.basis=:basis::text AND h.format=:format::text AND h.state='ready'
    AND h.build=:build::uuid AND h.revision=:revision::text::bigint
    AND h.installation=:installation::text AND h.publication=:publication::uuid
    AND p.lineage=:lineage::text AND p.stamp>=:stamp::text::bigint
    AND NOT EXISTS (SELECT 1 FROM library.collection_title_interest i WHERE i.build=h.build AND i.dirty IS NOT NULL)
)
SELECT w.step::integer AS step,k.name_key AS key,k.input_proof AS proof,k.terminal::text AS terminal,
       r.stored_subject_id::text AS original,r.driver,r.fact_id::text AS occurrence,live.subject_id::text AS member
FROM pinned h
CROSS JOIN unnest(:terminals::uuid[],:originals::uuid[],:occurrences::uuid[])
  WITH ORDINALITY AS w(terminal,original,occurrence,step)
CROSS JOIN LATERAL (
  SELECT name_key,input_proof,terminal FROM library.collection_title_key
  WHERE (route,collection_id,build,terminal)=(h.route,h.collection_id,h.build,w.terminal)
  LIMIT 1
) k
CROSS JOIN LATERAL (
  SELECT stored_subject_id,driver,fact_id FROM library.canonical_source_reference
  WHERE (route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)
      =(h.route,h.collection_id,h.generation,k.terminal,w.original,0::smallint,w.occurrence)
  LIMIT 1
) r
CROSS JOIN LATERAL (
  SELECT subject_id FROM library.collection_member
  WHERE (route,collection_id,member_id)=(h.route,h.collection_id,r.fact_id)
    AND subject_id=r.stored_subject_id AND deletion_id IS NULL
  LIMIT 1
) live
ORDER BY w.step;
