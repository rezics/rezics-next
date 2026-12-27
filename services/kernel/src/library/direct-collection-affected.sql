-- One prefix probe per side and changed ID, including unreadable references.
-- LIMIT prevents a large alias fibre from becoming the change scan.
SELECT EXISTS (
  SELECT 1
  FROM unnest(:ids::uuid[]) changed(id)
  LEFT JOIN LATERAL (
    SELECT true AS found FROM library.canonical_source_reference
    WHERE (route,collection_id,generation,driver,stored_subject_id)
      = (:route::integer,:collection_id::uuid,:generation::uuid,0::smallint,changed.id)
    LIMIT 1
  ) original ON true
  LEFT JOIN LATERAL (
    SELECT true AS found FROM library.canonical_source_reference
    WHERE (route,collection_id,generation,canonical_subject_id)
      = (:route,:collection_id,:generation,changed.id)
    LIMIT 1
  ) terminal ON true
  WHERE original.found OR terminal.found
  LIMIT 1
) AS affected
LIMIT 1;
