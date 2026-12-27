-- The live ordinal index bounds the entire occurrence set, including non-Subject items.
-- Keep the head row on empty. A missing canonical witness must not erase a live occurrence.
SELECT h.generation::text AS generation, m.member_id::text AS occurrence,
       m.subject_id::text AS original, r.canonical_subject_id::text AS terminal
FROM library.canonical_source_head h
JOIN library.canonical_source_generation g USING (route, collection_id, generation)
JOIN library.collection c USING (route, collection_id)
LEFT JOIN LATERAL (
  SELECT live.member_id, live.subject_id
  FROM library.collection_member live
  WHERE (live.route,live.collection_id) = (h.route,h.collection_id) AND live.deletion_id IS NULL
  ORDER BY live.ordinal_key,live.member_id
  LIMIT :limit::integer
) m ON true
LEFT JOIN LATERAL (
  SELECT ref.canonical_subject_id
  FROM library.canonical_source_reference ref
  WHERE m.subject_id IS NOT NULL AND (ref.route,ref.collection_id,ref.generation) = (h.route,h.collection_id,h.generation)
    AND ref.driver = 0 AND (ref.stored_subject_id,ref.fact_id) = (m.subject_id,m.member_id)
  LIMIT 2
) r ON true
WHERE h.route = :route AND h.collection_id = :collection_id AND h.generation = :generation
  AND g.state = 'complete' AND g.source_exhausted AND c.state = 'active'
  AND c.source_generation = :source_generation::text::bigint AND c.revision = :revision
ORDER BY m.member_id, r.canonical_subject_id;
