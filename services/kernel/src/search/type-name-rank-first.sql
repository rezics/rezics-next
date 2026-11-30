SELECT subject::text AS id, name_key, security_revision::text AS security_revision
FROM search.type_collection_rank_key
WHERE partition_no=0 AND physical_target=:target::text AND incarnation=:incarnation::text AND subject_type=:type::text
ORDER BY name_key,subject LIMIT :size::integer;
