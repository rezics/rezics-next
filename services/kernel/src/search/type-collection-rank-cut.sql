WITH target AS NOT MATERIALIZED (SELECT :target::text AS name, :incarnation::text AS uuid)
SELECT p.subject_type, p.revision::text AS revision, p.ready
FROM search.type_collection_rank_publication p CROSS JOIN target t
WHERE p.partition_no=0 AND p.physical_target=t.name AND p.incarnation=t.uuid AND p.subject_type=ANY(:types::text[])
  -- A submitted engine write can precede durable intake, and intake precedes rank settlement.
  AND NOT EXISTS (
    SELECT 1 FROM search.identity_writer w WHERE w.physical_target=t.name AND w.incarnation=t.uuid
      AND w.writer_token IS NOT NULL
  )
  AND NOT EXISTS (
    SELECT 1 FROM search.type_collection_rank_dirty d WHERE d.physical_target=t.name AND d.incarnation=t.uuid
  )
ORDER BY p.subject_type;
