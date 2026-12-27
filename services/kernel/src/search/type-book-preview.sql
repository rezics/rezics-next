SELECT subject, hashtext(subject::text) AS slot, security_revision::text AS security_revision
FROM search.type_collection_rank_key
WHERE partition_no=0 AND physical_target=:target::text AND incarnation=:incarnation::text
  AND subject_type='schema:Book';
