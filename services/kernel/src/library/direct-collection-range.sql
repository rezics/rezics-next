-- The curated generation has one driver-0 reference per live Subject occurrence.
-- Never filter out an invalid reference or a missing membership before LIMIT.
WITH input AS NOT MATERIALIZED (
  SELECT :route::integer AS route, :collection_id::uuid AS collection_id, :generation::uuid AS generation,
         :terminal::nullable(uuid) AS terminal, :original::nullable(uuid) AS original,
         :occurrence::nullable(uuid) AS occurrence, :limit::integer AS batch_limit
)
SELECT r.canonical_subject_id::text AS terminal, r.stored_subject_id::text AS original,
       r.fact_id::text AS occurrence, r.driver, live.subject_id::text AS member
FROM input i CROSS JOIN LATERAL (
  (SELECT canonical_subject_id,stored_subject_id,driver,fact_id
   FROM library.canonical_source_reference
   WHERE i.terminal IS NULL AND (route,collection_id,generation)=(i.route,i.collection_id,i.generation)
   ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT i.batch_limit)
  UNION ALL
  (SELECT canonical_subject_id,stored_subject_id,driver,fact_id
   FROM library.canonical_source_reference
   WHERE i.terminal IS NOT NULL AND (route,collection_id,generation)=(i.route,i.collection_id,i.generation)
     AND (canonical_subject_id,stored_subject_id,driver,fact_id)>(i.terminal,i.original,0::smallint,i.occurrence)
   ORDER BY canonical_subject_id,stored_subject_id,driver,fact_id LIMIT i.batch_limit)
) r
LEFT JOIN LATERAL (
  SELECT subject_id FROM library.collection_member
  WHERE (route,collection_id,member_id)=(i.route,i.collection_id,r.fact_id) AND deletion_id IS NULL LIMIT 1
) live ON true
ORDER BY r.canonical_subject_id,r.stored_subject_id,r.driver,r.fact_id;
