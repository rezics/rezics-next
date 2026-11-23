SELECT subject_type, revision::text AS revision, ready
FROM search.type_collection_rank_publication
WHERE partition_no=0 AND physical_target=:target::text AND incarnation=:incarnation::text
  AND subject_type=ANY(:types::text[])
ORDER BY subject_type;
