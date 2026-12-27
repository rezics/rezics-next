-- One stored original has exactly one terminal under the complete current cut.
-- The first matching occurrence suffices, even in a very large alias group.
SELECT c.id::text AS id, o.terminal::text AS original, t.terminal::text AS terminal
FROM unnest(:ids::uuid[]) c(id)
LEFT JOIN LATERAL (
  SELECT canonical_subject_id AS terminal FROM library.canonical_source_reference
  WHERE (route,collection_id,generation,driver,stored_subject_id)
    = (:route::integer,:collection_id::uuid,:generation::uuid,0::smallint,c.id)
  LIMIT 1
) o ON true
LEFT JOIN LATERAL (
  SELECT canonical_subject_id AS terminal FROM library.canonical_source_reference
  WHERE (route,collection_id,generation,canonical_subject_id)=(:route,:collection_id,:generation,c.id)
  LIMIT 1
) t ON true;
