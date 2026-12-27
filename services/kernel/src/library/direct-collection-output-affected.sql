-- Check all selected keys, terminals and whole-query supports, even for a hidden original.
SELECT EXISTS (
  SELECT 1
  FROM unnest(:ids::uuid[]) changed(id)
  LEFT JOIN LATERAL (
    SELECT true AS found FROM semantic.identity_public_output_original
    WHERE (partition_no,capture_id,original)=(:partition_no::integer,:generation::uuid,changed.id)
    LIMIT 1
  ) retained ON true
  LEFT JOIN LATERAL (
    SELECT true AS found FROM semantic.identity_public_output_original
    WHERE (partition_no,capture_id,terminal)=(:partition_no,:generation,changed.id)
    LIMIT 1
  ) target ON true
  LEFT JOIN LATERAL (
    SELECT true AS found FROM library.collection_source_output_member
    WHERE (route,collection_id,generation,original_subject_id)=(:route::integer,:collection_id::uuid,:generation,changed.id)
      AND original_subject_id IS NOT NULL
    LIMIT 1
  ) restored ON true
  WHERE retained.found OR target.found OR restored.found
  LIMIT 1
) AS affected
LIMIT 1;
