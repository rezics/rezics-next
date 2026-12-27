-- Both lookups include their complete primary key. No alias fibre is scanned at close.
SELECT k.terminal::text AS terminal
FROM unnest(:terminals::uuid[], :originals::uuid[], :occurrences::uuid[]) k(terminal,original,occurrence)
CROSS JOIN LATERAL (
  SELECT 1 FROM library.canonical_source_reference
  WHERE (route,collection_id,generation,canonical_subject_id,stored_subject_id,driver,fact_id)
    = (:route::integer,:collection_id::uuid,:generation::uuid,k.terminal,k.original,0,k.occurrence)
  LIMIT 1
) ref
CROSS JOIN LATERAL (
  SELECT 1 FROM library.collection_member
  WHERE (route,collection_id,member_id)=(:route,:collection_id,k.occurrence)
    AND subject_id=k.original AND deletion_id IS NULL
  LIMIT 1
) live;
