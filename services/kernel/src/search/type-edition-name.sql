SELECT subject::text AS id, count_key, name_key, security_revision::text AS security_revision
FROM search.type_collection_rank_key
WHERE partition_no=0 AND physical_target=:target::text AND incarnation=:incarnation::text AND subject_type='bf:Instance'
  AND (name_key,subject)>(decode(:name_hex::text,'hex'),:subject::uuid)
ORDER BY name_key,subject LIMIT :size::integer;
